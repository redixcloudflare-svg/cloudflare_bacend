/**
 * Cloudflare Worker backend for Invitation Card Maker.
 *
 * Security & Pagination model:
 * - `wrangler.jsonc` sets `run_worker_first: ["/catalog/*", "/api/*"]`.
 * - Each category has its own static JSON file under `public/catalog/<category>.json`
 *   (e.g. `trending.json`, `wedding_card.json`, `birthday_card.json`).
 * - `/catalog/<categoryKey>.json?page=1&limit=10` verifies HMAC-SHA256 headers,
 *   resolves single or composite categories (e.g. `wedding_main`, `birthday_main`,
 *   `baby_main`, `trending_cloud`), slices the requested page on the edge, and
 *   returns `{ version, category, page, limit, totalCards, hasMore, cards }`.
 * - `/cards/*.webp` stay static-first (0 Worker invocations, $0 bandwidth).
 */

const ALLOWED_APP_ID = "ac.invitation.card.maker";
const MAX_CLOCK_SKEW_SECONDS = 300;
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 50;
const TEXT_ENCODER = new TextEncoder();

const COMPOSITE_CATEGORY_MAP = {
  trending_cloud: ["trending"],
  trending: ["trending"],
  christmas: ["christmas_card"],
  baptism: ["baptism_card"],
  birthday_main: ["birthday_main", "birthday_card", "kids_birthday_card", "birthday_invites"],
  birthday: ["birthday_main", "birthday_card", "kids_birthday_card", "birthday_invites"],
  birthday_card: ["birthday_card", "folded_birthday_card"],
  folded_birthday_card: ["folded_birthday_card"],
  folded_birthday: ["folded_birthday_card"],
  birthday_invites: ["birthday_invites", "birthday_card", "birthday_main"],
  wedding_main: ["wedding_main", "wedding_card", "engagement_card", "anniversary_card"],
  wedding: ["wedding_main", "wedding_card", "engagement_card", "anniversary_card"],
  baby_main: ["baby_main", "babyshower_card", "baby_shower_card", "gender_reveal", "gender_reveal_card", "birth_card"],
  birth_main: ["birth_main", "babyshower_card", "baby_shower_card", "gender_reveal", "gender_reveal_card", "birth_card"],
  baby: ["baby_main", "babyshower_card", "baby_shower_card", "gender_reveal", "gender_reveal_card", "birth_card"],
  babyshower_card: ["babyshower_card", "baby_shower_card"],
  gender_reveal: ["gender_reveal", "gender_reveal_card"],
  housewarming_card: ["housewarming_card", "new_house_card"]
};

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store"
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: JSON_HEADERS
  });
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length !== 64 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function verifyAppSignature(request, env, pathname) {
  const secret = env.APP_SIGNING_SECRET;
  if (typeof secret !== "string" || secret.length < 16) {
    return { ok: false, status: 503, error: "server_not_configured" };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const appId = (request.headers.get("x-app-id") || "").trim();
  if (appId !== ALLOWED_APP_ID) {
    return { ok: false, status: 401, error: "unauthorized_app", serverTimeSec: nowSec };
  }

  const tsRaw = (request.headers.get("x-app-ts") || "").trim();
  if (!/^\d{9,12}$/.test(tsRaw)) {
    return { ok: false, status: 401, error: "invalid_timestamp", serverTimeSec: nowSec };
  }
  const tsSec = Number.parseInt(tsRaw, 10);
  if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, status: 401, error: "timestamp_expired", serverTimeSec: nowSec };
  }

  const sigBytes = hexToBytes((request.headers.get("x-app-sig") || "").trim());
  if (!sigBytes) {
    return { ok: false, status: 401, error: "invalid_signature", serverTimeSec: nowSec };
  }

  const key = await crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const canonical = `${appId}|${pathname}|${tsRaw}`;
  const valid = await crypto.subtle.verify("HMAC", key, sigBytes, TEXT_ENCODER.encode(canonical));
  if (!valid) {
    return { ok: false, status: 401, error: "signature_mismatch", serverTimeSec: nowSec };
  }

  return { ok: true };
}

async function loadCategoryAssetCards(requestUrl, env, categoryName) {
  const assetUrl = new URL(`/catalog/${categoryName}.json`, requestUrl.origin);
  const res = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: "GET" }));
  if (!res.ok) {
    return { version: 1, updatedAt: null, cards: [] };
  }
  try {
    const parsed = await res.json();
    const cards = Array.isArray(parsed?.cards) ? parsed.cards : [];
    return {
      version: typeof parsed?.version === "number" ? parsed.version : 1,
      updatedAt: parsed?.updatedAt ?? null,
      cards
    };
  } catch {
    return { version: 1, updatedAt: null, cards: [] };
  }
}

async function handleStickersCatalog(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
  }

  const assetUrl = new URL("/catalog/stickers.json", url.origin);
  const res = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: "GET" }));
  if (!res.ok) {
    return jsonResponse({ ok: true, version: 1, updatedAt: null, categories: [] });
  }
  try {
    const parsed = await res.json();
    const categories = Array.isArray(parsed?.categories) ? parsed.categories : [];
    return jsonResponse({
      ok: true,
      version: typeof parsed?.version === "number" ? parsed.version : 1,
      updatedAt: parsed?.updatedAt ?? null,
      categories
    });
  } catch {
    return jsonResponse({ ok: true, version: 1, updatedAt: null, categories: [] });
  }
}

async function handleCategoryCatalog(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
  }

  const rawSlug = url.pathname.slice("/catalog/".length, -".json".length).trim().toLowerCase();
  if (!/^[a-z0-9_]+$/.test(rawSlug)) {
    return jsonResponse({ ok: false, error: "invalid_category" }, 400);
  }

  const pageParam = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const limitParam = Number.parseInt(url.searchParams.get("limit") ?? String(DEFAULT_PAGE_SIZE), 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const limit = Number.isFinite(limitParam) && limitParam > 0
    ? Math.min(limitParam, MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;

  const targetFiles = COMPOSITE_CATEGORY_MAP[rawSlug] ?? [rawSlug];
  const loadedChunks = await Promise.all(
    targetFiles.map((cat) => loadCategoryAssetCards(url, env, cat))
  );

  let maxVersion = 1;
  let latestUpdatedAt = null;
  const seenIds = new Set();
  const mergedCards = [];

  for (const chunk of loadedChunks) {
    if (chunk.version > maxVersion) maxVersion = chunk.version;
    if (chunk.updatedAt && (!latestUpdatedAt || chunk.updatedAt > latestUpdatedAt)) {
      latestUpdatedAt = chunk.updatedAt;
    }
    for (const card of chunk.cards) {
      if (!card?.id || seenIds.has(card.id)) continue;
      seenIds.add(card.id);
      mergedCards.push(card);
    }
  }

  const totalCards = mergedCards.length;
  const start = (page - 1) * limit;
  const pagedCards = start < totalCards ? mergedCards.slice(start, start + limit) : [];
  const hasMore = start + pagedCards.length < totalCards;

  return jsonResponse({
    ok: true,
    version: maxVersion,
    updatedAt: latestUpdatedAt,
    category: rawSlug,
    page,
    limit,
    totalCards,
    hasMore,
    cards: pagedCards
  });
}

function getUtcDayBounds() {
  const now = new Date();
  const dateUtc = now.toISOString().slice(0, 10);
  const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return {
    nowIso: now.toISOString(),
    dateUtc,
    resetsAtUtc: tomorrow.toISOString()
  };
}

function normalizeUserKey(rawKey) {
  if (typeof rawKey !== "string") return null;
  const trimmed = rawKey.trim();
  if (trimmed.length < 4 || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

function getDailyLimit(env) {
  const parsed = Number.parseInt(env.DAILY_AI_CREDITS_FREE ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

async function handleCreditStatus(request, env) {
  const url = new URL(request.url);
  const userKey = normalizeUserKey(url.searchParams.get("deviceId"));
  if (!userKey) {
    return jsonResponse({ ok: false, error: "invalid_device_id" }, 400);
  }

  const isPremium = url.searchParams.get("isPremium") === "1" || url.searchParams.get("isPremium") === "true";
  const dailyLimit = getDailyLimit(env);
  const { dateUtc, resetsAtUtc } = getUtcDayBounds();

  if (isPremium) {
    return jsonResponse({
      ok: true,
      allowed: true,
      isPremium: true,
      used: 0,
      remaining: -1,
      dailyLimit: -1,
      dateUtc,
      resetsAtUtc
    });
  }

  const row = await env.DB.prepare(
    "SELECT used_count FROM ai_daily_credits WHERE user_key = ?1 AND date_utc = ?2"
  )
    .bind(userKey, dateUtc)
    .first();

  const used = row?.used_count ?? 0;
  const remaining = Math.max(0, dailyLimit - used);

  return jsonResponse({
    ok: true,
    allowed: remaining > 0,
    isPremium: false,
    used,
    remaining,
    dailyLimit,
    dateUtc,
    resetsAtUtc
  });
}

async function handleConsumeCredit(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const userKey = normalizeUserKey(body?.deviceId);
  if (!userKey) {
    return jsonResponse({ ok: false, error: "invalid_device_id" }, 400);
  }

  const isPremium = body?.isPremium === true;
  const dailyLimit = getDailyLimit(env);
  const { nowIso, dateUtc, resetsAtUtc } = getUtcDayBounds();

  if (isPremium) {
    return jsonResponse({
      ok: true,
      allowed: true,
      reason: "premium",
      used: 0,
      remaining: -1,
      dailyLimit: -1,
      dateUtc,
      resetsAtUtc
    });
  }

  const updated = await env.DB.prepare(
    `INSERT INTO ai_daily_credits (user_key, date_utc, used_count, daily_limit, updated_at)
     VALUES (?1, ?2, 1, ?3, ?4)
     ON CONFLICT(user_key, date_utc) DO UPDATE SET
       used_count = ai_daily_credits.used_count + 1,
       updated_at = excluded.updated_at
     WHERE ai_daily_credits.used_count < ?3
     RETURNING used_count`
  )
    .bind(userKey, dateUtc, dailyLimit, nowIso)
    .first();

  if (!updated) {
    return jsonResponse(
      {
        ok: false,
        allowed: false,
        reason: "daily_limit_reached",
        used: dailyLimit,
        remaining: 0,
        dailyLimit,
        dateUtc,
        resetsAtUtc
      },
      429
    );
  }

  const used = updated.used_count;
  const remaining = Math.max(0, dailyLimit - used);

  return jsonResponse({
    ok: true,
    allowed: true,
    reason: "daily_free_credit",
    used,
    remaining,
    dailyLimit,
    dateUtc,
    resetsAtUtc
  });
}

function generateCardId(length = 10) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const random = new Uint8Array(length);
  crypto.getRandomValues(random);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[random[i] % alphabet.length];
  }
  return out;
}

async function uploadToSupabaseStorage(supabaseUrl, bucket, serviceKey, objectPath, body, contentType) {
  const targetUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
  const headers = {
    apikey: serviceKey,
    "content-type": contentType,
    "x-upsert": "true",
    "cache-control": "public, max-age=31536000"
  };
  if (!serviceKey.startsWith("sb_secret_")) {
    headers.authorization = `Bearer ${serviceKey}`;
  }
  const res = await fetch(targetUrl, {
    method: "POST",
    headers,
    body
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`supabase_upload_${res.status}: ${detail}`);
  }
}

async function handleEcardUpload(request, env) {
  const supabaseUrl = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const bucket = (env.SUPABASE_BUCKET || "ecard-invites").trim();
  const serviceKey = (env.SUPABASE_SERVICE_KEY || "").trim();

  if (!supabaseUrl || !bucket || !serviceKey) {
    return jsonResponse({ ok: false, error: "ecard_storage_not_configured" }, 503);
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_multipart_body" }, 400);
  }

  const maxBytes = 2 * 1024 * 1024;
  const pageEntries = [
    { field: "front", filename: "front.webp", jsonKey: "frontUrl", required: true },
    { field: "insideLeft", filename: "inside_left.webp", jsonKey: "insideLeftUrl", required: false },
    { field: "insideRight", filename: "inside_right.webp", jsonKey: "insideRightUrl", required: false },
    { field: "back", filename: "back.webp", jsonKey: "backUrl", required: false }
  ];

  const cardId = generateCardId(10);
  const publicBase = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/invites/${cardId}`;
  const cardPayload = {
    id: cardId,
    title: String(formData.get("title") || "Invitation Maker eCard").trim().slice(0, 100),
    subtitle: String(formData.get("subtitle") || "Online Foldable Card").trim().slice(0, 120),
    createdAt: new Date().toISOString()
  };

  try {
    for (const item of pageEntries) {
      const part = formData.get(item.field);
      if (!part || typeof part.arrayBuffer !== "function") {
        if (item.required) {
          return jsonResponse({ ok: false, error: `missing_${item.field}` }, 400);
        }
        continue;
      }
      const bytes = await part.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
        return jsonResponse({ ok: false, error: `invalid_size_${item.field}` }, 400);
      }
      const mime = (part.type || "image/webp").startsWith("image/") ? part.type : "image/webp";
      await uploadToSupabaseStorage(
        supabaseUrl,
        bucket,
        serviceKey,
        `invites/${cardId}/${item.filename}`,
        bytes,
        mime
      );
      cardPayload[item.jsonKey] = `${publicBase}/${item.filename}`;
    }

    await uploadToSupabaseStorage(
      supabaseUrl,
      bucket,
      serviceKey,
      `invites/${cardId}/card.json`,
      JSON.stringify(cardPayload),
      "application/json; charset=utf-8"
    );
  } catch (err) {
    return jsonResponse({ ok: false, error: "storage_upload_failed", detail: String(err?.message || err) }, 502);
  }

  const viewerBase = (env.ECARD_VIEWER_BASE_URL || "").trim();
  const viewerUrl = viewerBase
    ? `${viewerBase}${viewerBase.includes("?") ? "&" : "?"}id=${cardId}`
    : null;

  return jsonResponse({
    ok: true,
    id: cardId,
    viewerUrl,
    cardJsonUrl: `${publicBase}/card.json`,
    card: cardPayload
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    const isCatalogPath = pathname.startsWith("/catalog/") && pathname.endsWith(".json");
    const isProtected = isCatalogPath || pathname.startsWith("/api/");
    if (isProtected) {
      const auth = await verifyAppSignature(request, env, pathname);
      if (!auth.ok) {
        return jsonResponse(
          {
            ok: false,
            error: auth.error,
            ...(auth.serverTimeSec ? { serverTimeSec: auth.serverTimeSec } : {})
          },
          auth.status
        );
      }
    }

    if (pathname === "/catalog/stickers.json") {
      return handleStickersCatalog(request, env, url);
    }

    if (isCatalogPath) {
      return handleCategoryCatalog(request, env, url);
    }

    if (request.method === "GET" && pathname === "/api/health") {
      const { dateUtc, resetsAtUtc } = getUtcDayBounds();
      return jsonResponse({
        ok: true,
        service: "invitation-card-maker-api",
        dailyLimit: getDailyLimit(env),
        dateUtc,
        resetsAtUtc
      });
    }

    if (request.method === "GET" && pathname === "/api/ai-credit/status") {
      return handleCreditStatus(request, env);
    }

    if (request.method === "POST" && pathname === "/api/ecard/upload") {
      return handleEcardUpload(request, env);
    }

    if (request.method === "POST" && pathname === "/api/ai-credit/consume") {
      return handleConsumeCredit(request, env);
    }

    if (pathname.startsWith("/api/")) {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
