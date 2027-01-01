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
  trending_cloud: [/*"wedding_suites",*/ "trending"],
  trending: [/*"wedding_suites", */"trending"],
  christmas: ["christmas_card"],
  baptism: ["baptism_card"],
  birthday_main: ["birthday_main", "birthday_card", "kids_birthday_card", "birthday_invites"],
  birthday: ["birthday_main", "birthday_card", "kids_birthday_card", "birthday_invites"],
  birthday_card: ["birthday_card", "folded_birthday_card"],
  folded_birthday_card: ["folded_birthday_card"],
  folded_birthday: ["folded_birthday_card"],
  birthday_invites: ["birthday_invites", "birthday_card", "birthday_main"],
//  wedding_suites: ["wedding_suites"],
  wedding_card: [/*"wedding_suites",*/ "wedding_card"],
  wedding_main: [/*"wedding_suites",*/ "wedding_main", "wedding_card", "engagement_card", "anniversary_card"],
  wedding: [/*"wedding_suites",*/ "wedding_main", "wedding_card", "engagement_card", "anniversary_card"],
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

const ECARD_FILENAMES = ["front.webp", "inside_left.webp", "inside_right.webp", "back.webp", "card.json"];
const ECARD_FREE_MAX_ACTIVE = 1;
const ECARD_FREE_EXPIRES_DAYS = 7;
const ECARD_FREE_DAILY_CAP = 5;
const ECARD_PRO_MAX_ACTIVE = 3;
const ECARD_PRO_EXPIRES_DAYS = 15;
const ECARD_PRO_DAILY_CAP = 15;

let ecardTablesInitialized = false;

async function ensureEcardTables(db) {
  if (ecardTablesInitialized || !db) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS ecard_shares (
        card_id TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        title TEXT NOT NULL,
        is_premium INTEGER NOT NULL DEFAULT 0,
        total_bytes INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_ecard_shares_user_created ON ecard_shares (user_key, created_at ASC)"),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_ecard_shares_expires_at ON ecard_shares (expires_at)"),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS ecard_daily_uploads (
        user_key TEXT NOT NULL,
        date_utc TEXT NOT NULL,
        upload_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_key, date_utc)
      )
    `)
  ]);
  ecardTablesInitialized = true;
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

function buildSupabaseHeaders(serviceKey, extraHeaders = {}) {
  const headers = {
    apikey: serviceKey,
    ...extraHeaders
  };
  if (!serviceKey.startsWith("sb_secret_")) {
    headers.authorization = `Bearer ${serviceKey}`;
  }
  return headers;
}

async function uploadToSupabaseStorage(supabaseUrl, bucket, serviceKey, objectPath, body, contentType) {
  const targetUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;
  const headers = buildSupabaseHeaders(serviceKey, {
    "content-type": contentType,
    "x-upsert": "true",
    "cache-control": "public, max-age=31536000"
  });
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

async function deleteSupabaseCardObjects(supabaseUrl, bucket, serviceKey, cardId) {
  if (!supabaseUrl || !bucket || !serviceKey || !cardId) return;
  const headers = buildSupabaseHeaders(serviceKey);
  const targets = new Set(ECARD_FILENAMES);
  let matchedPages = false;
  try {
    const cardRes = await fetch(
      `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/invites/${cardId}/card.json`,
      { method: "GET" }
    );
    if (cardRes.ok) {
      const cardData = await cardRes.json();
      if (Array.isArray(cardData?.pages)) {
        matchedPages = true;
        for (let i = 0; i < cardData.pages.length; i++) {
          targets.add(`page_${i}.webp`);
        }
      }
    }
  } catch {
    // Fallback to clearing full multi-page range if card.json could not be fetched
  }
  if (!matchedPages) {
    for (let i = 0; i < 15; i++) {
      targets.add(`page_${i}.webp`);
    }
  }
  await Promise.allSettled(
    Array.from(targets).map((filename) => {
      const targetUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/invites/${cardId}/${filename}`;
      return fetch(targetUrl, { method: "DELETE", headers });
    })
  );
}

async function deleteCardIdsFromD1AndStorage(env, cardIds) {
  if (!cardIds || cardIds.length === 0) return;
  const supabaseUrl = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const bucket = (env.SUPABASE_BUCKET || "ecard-invites").trim();
  const serviceKey = (env.SUPABASE_SERVICE_KEY || "").trim();

  await Promise.allSettled(
    cardIds.map((cardId) => deleteSupabaseCardObjects(supabaseUrl, bucket, serviceKey, cardId))
  );

  if (env.DB) {
    await env.DB.batch(
      cardIds.map((cardId) => env.DB.prepare("DELETE FROM ecard_shares WHERE card_id = ?").bind(cardId))
    );
  }
}

async function cleanupExpiredEcards(env, limit = 100) {
  const supabaseUrl = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const bucket = (env.SUPABASE_BUCKET || "ecard-invites").trim();
  const serviceKey = (env.SUPABASE_SERVICE_KEY || "").trim();
  if (!env.DB || !supabaseUrl || !bucket || !serviceKey) return 0;

  await ensureEcardTables(env.DB);
  const nowIso = new Date().toISOString();
  const expiredRows = await env.DB.prepare(
    "SELECT card_id FROM ecard_shares WHERE expires_at <= ? ORDER BY expires_at ASC LIMIT ?"
  )
    .bind(nowIso, limit)
    .all();

  const cardIds = (expiredRows.results || []).map((r) => r.card_id).filter(Boolean);
  if (cardIds.length === 0) return 0;

  await deleteCardIdsFromD1AndStorage(env, cardIds);
  return cardIds.length;
}

async function handleEcardUpload(request, env) {
  const supabaseUrl = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const bucket = (env.SUPABASE_BUCKET || "ecard-invites").trim();
  const serviceKey = (env.SUPABASE_SERVICE_KEY || "").trim();

  if (!supabaseUrl || !bucket || !serviceKey || !env.DB) {
    return jsonResponse({ ok: false, error: "ecard_storage_not_configured" }, 503);
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_multipart_body" }, 400);
  }

  const userKey = normalizeUserKey(formData.get("deviceId"));
  if (!userKey) {
    return jsonResponse({ ok: false, error: "invalid_device_id" }, 400);
  }

  const rawPremium = String(formData.get("isPremium") || "").trim().toLowerCase();
  const isPremium = rawPremium === "1" || rawPremium === "true";
  const maxActive = isPremium ? ECARD_PRO_MAX_ACTIVE : ECARD_FREE_MAX_ACTIVE;
  const expiresDays = isPremium ? ECARD_PRO_EXPIRES_DAYS : ECARD_FREE_EXPIRES_DAYS;
  const dailyCap = isPremium ? ECARD_PRO_DAILY_CAP : ECARD_FREE_DAILY_CAP;

  const rawReplace = String(formData.get("replaceExisting") || "").trim().toLowerCase();
  const replaceExisting = rawReplace === "1" || rawReplace === "true";
  const requestedReplaceId = String(formData.get("replaceCardId") || "").trim();

  await ensureEcardTables(env.DB);
  const { nowIso, dateUtc, resetsAtUtc } = getUtcDayBounds();

  const expiredUserRows = await env.DB.prepare(
    "SELECT card_id FROM ecard_shares WHERE user_key = ? AND expires_at <= ?"
  )
    .bind(userKey, nowIso)
    .all();
  const expiredUserIds = (expiredUserRows.results || []).map((r) => r.card_id).filter(Boolean);
  if (expiredUserIds.length > 0) {
    await deleteCardIdsFromD1AndStorage(env, expiredUserIds);
  }

  const dailyRow = await env.DB.prepare(
    "SELECT upload_count FROM ecard_daily_uploads WHERE user_key = ? AND date_utc = ?"
  )
    .bind(userKey, dateUtc)
    .first();
  const dailyUsed = dailyRow?.upload_count ?? 0;
  if (dailyUsed >= dailyCap) {
    return jsonResponse(
      {
        ok: false,
        error: "daily_upload_limit_reached",
        dailyLimit: dailyCap,
        dailyUsed,
        dateUtc,
        resetsAtUtc
      },
      429
    );
  }

  const activeRows = await env.DB.prepare(
    "SELECT card_id, title, is_premium, total_bytes, expires_at, created_at FROM ecard_shares WHERE user_key = ? AND expires_at > ? ORDER BY created_at ASC"
  )
    .bind(userKey, nowIso)
    .all();
  const activeCards = activeRows.results || [];

  const cardsToReplace = [];
  if (activeCards.length >= maxActive) {
    if (!replaceExisting) {
      return jsonResponse(
        {
          ok: false,
          error: "active_limit_reached",
          maxActive,
          activeCount: activeCards.length,
          expiresDays,
          activeCards: activeCards.map((row) => ({
            id: row.card_id,
            title: row.title,
            createdAt: row.created_at,
            expiresAt: row.expires_at
          }))
        },
        409
      );
    }

    const needToRemove = activeCards.length - maxActive + 1;
    if (requestedReplaceId) {
      const chosen = activeCards.find((row) => row.card_id === requestedReplaceId);
      if (chosen) {
        cardsToReplace.push(chosen.card_id);
      }
    }
    for (const row of activeCards) {
      if (cardsToReplace.length >= needToRemove) break;
      if (!cardsToReplace.includes(row.card_id)) {
        cardsToReplace.push(row.card_id);
      }
    }
  }

  const maxBytes = 2 * 1024 * 1024;
  const hasBookletPages = Boolean(formData.get("page_0"));
  const preparedParts = [];
  let totalBytes = 0;

  if (hasBookletPages) {
    const maxBookletPages = 15;
    for (let i = 0; i < maxBookletPages; i++) {
      const field = `page_${i}`;
      const part = formData.get(field);
      if (!part || typeof part.arrayBuffer !== "function") {
        if (i === 0) {
          return jsonResponse({ ok: false, error: "missing_page_0" }, 400);
        }
        break;
      }
      const bytes = await part.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
        return jsonResponse({ ok: false, error: `invalid_size_${field}` }, 400);
      }
      const mime = (part.type || "image/webp").startsWith("image/") ? part.type : "image/webp";
      totalBytes += bytes.byteLength;
      preparedParts.push({ field, filename: `page_${i}.webp`, isBookletPage: true, bytes, mime });
    }
  } else {
    const pageEntries = [
      { field: "front", filename: "front.webp", jsonKey: "frontUrl", required: true },
      { field: "insideLeft", filename: "inside_left.webp", jsonKey: "insideLeftUrl", required: false },
      { field: "insideRight", filename: "inside_right.webp", jsonKey: "insideRightUrl", required: false },
      { field: "back", filename: "back.webp", jsonKey: "backUrl", required: false }
    ];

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
      totalBytes += bytes.byteLength;
      preparedParts.push({ ...item, isBookletPage: false, bytes, mime });
    }
  }

  const cardId = generateCardId(10);
  const createdMs = Date.now();
  const createdAt = new Date(createdMs).toISOString();
  const expiresAt = new Date(createdMs + expiresDays * 24 * 60 * 60 * 1000).toISOString();
  const publicBase = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/invites/${cardId}`;
  const cardTitle = String(formData.get("title") || "Invitation Maker eCard").trim().slice(0, 100);
  const cardPayload = {
    id: cardId,
    title: cardTitle,
    subtitle: String(formData.get("subtitle") || (hasBookletPages ? "Online Invitation" : "Online Foldable Card")).trim().slice(0, 120),
    createdAt,
    expiresAt,
    expiresDays
  };
  if (hasBookletPages) {
    cardPayload.pages = [];
    const rawActions = formData.get("pageActions");
    if (typeof rawActions === "string" && rawActions.trim().length > 0 && rawActions.length <= 32768) {
      try {
        const parsed = JSON.parse(rawActions);
        if (Array.isArray(parsed)) {
          const clampRatio = (val, fallback) => {
            const num = Number(val);
            return Number.isFinite(num) ? Math.min(1, Math.max(0, num)) : fallback;
          };
          cardPayload.pageActions = parsed
            .slice(0, 15)
            .filter((item) => item && Number.isInteger(item.pageIndex) && item.pageIndex >= 0 && item.pageIndex < 15)
            .map((item) => ({
              pageIndex: item.pageIndex,
              eventTitle: String(item.eventTitle || "").trim().slice(0, 80),
              eventDate: String(item.eventDate || "").trim().slice(0, 32),
              eventTime: String(item.eventTime || "").trim().slice(0, 16),
              mapUrl: String(item.mapUrl || "").trim().slice(0, 500),
              mapXRatio: clampRatio(item.mapXRatio, 0.5),
              mapYRatio: clampRatio(item.mapYRatio, 0.843),
              mapWidthRatio: clampRatio(item.mapWidthRatio, 0.42),
              mapHeightRatio: clampRatio(item.mapHeightRatio, 0.055),
              calendarXRatio: clampRatio(item.calendarXRatio, 0.5),
              calendarYRatio: clampRatio(item.calendarYRatio, 0.905),
              calendarWidthRatio: clampRatio(item.calendarWidthRatio, 0.42),
              calendarHeightRatio: clampRatio(item.calendarHeightRatio, 0.055)
            }));
        }
      } catch {
        // Ignore malformed optional pageActions metadata
      }
    }
    const rawCountdowns = formData.get("pageCountdowns");
    if (typeof rawCountdowns === "string" && rawCountdowns.trim().length > 0 && rawCountdowns.length <= 16384) {
      try {
        const parsedCd = JSON.parse(rawCountdowns);
        if (Array.isArray(parsedCd)) {
          const clampRatio = (val, fallback) => {
            const num = Number(val);
            return Number.isFinite(num) ? Math.min(1, Math.max(0, num)) : fallback;
          };
          cardPayload.pageCountdowns = parsedCd
            .slice(0, 5)
            .filter((item) => item && Number.isInteger(item.pageIndex) && item.pageIndex >= 0 && item.pageIndex < 15 && Array.isArray(item.slots))
            .map((item) => ({
              pageIndex: item.pageIndex,
              targetDate: String(item.targetDate || "2027-07-04").trim().slice(0, 32),
              targetTime: String(item.targetTime || "18:00").trim().slice(0, 16),
              slots: item.slots.slice(0, 8).map((slot) => ({
                key: String(slot?.key || "").trim().slice(0, 32),
                xRatio: clampRatio(slot?.xRatio, 0.5),
                yRatio: clampRatio(slot?.yRatio, 0.5),
                fontSizeRatio: clampRatio(slot?.fontSizeRatio, 0.045),
                colorHex: /^#[0-9a-fA-F]{6}$/.test(String(slot?.colorHex || "").trim())
                  ? String(slot.colorHex).trim()
                  : "#FFFFFF",
                fontName: String(slot?.fontName || "Great Vibes Regular.ttf").trim().slice(0, 64)
              }))
            }));
        }
      } catch {
        // Ignore malformed optional pageCountdowns metadata
      }
    }
  }

  try {
    for (const part of preparedParts) {
      await uploadToSupabaseStorage(
        supabaseUrl,
        bucket,
        serviceKey,
        `invites/${cardId}/${part.filename}`,
        part.bytes,
        part.mime
      );
      const fileUrl = `${publicBase}/${part.filename}`;
      if (part.isBookletPage) {
        cardPayload.pages.push(fileUrl);
        if (!cardPayload.frontUrl) {
          cardPayload.frontUrl = fileUrl;
        }
      } else {
        cardPayload[part.jsonKey] = fileUrl;
      }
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
    await deleteSupabaseCardObjects(supabaseUrl, bucket, serviceKey, cardId).catch(() => {});
    return jsonResponse({ ok: false, error: "storage_upload_failed", detail: String(err?.message || err) }, 502);
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO ecard_shares (card_id, user_key, title, is_premium, total_bytes, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(cardId, userKey, cardTitle, isPremium ? 1 : 0, totalBytes, expiresAt, createdAt),
    env.DB.prepare(
      `INSERT INTO ecard_daily_uploads (user_key, date_utc, upload_count, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(user_key, date_utc)
       DO UPDATE SET upload_count = upload_count + 1, updated_at = excluded.updated_at`
    ).bind(userKey, dateUtc, createdAt)
  ]);

  if (cardsToReplace.length > 0) {
    await deleteCardIdsFromD1AndStorage(env, cardsToReplace);
  }

  const viewerBase = (
    (hasBookletPages ? env.SUITE_VIEWER_BASE_URL : "") ||
    env.ECARD_VIEWER_BASE_URL ||
    ""
  ).trim();
  const viewerUrl = viewerBase
    ? `${viewerBase}${viewerBase.includes("?") ? "&" : "?"}id=${cardId}`
    : null;

  return jsonResponse({
    ok: true,
    id: cardId,
    viewerUrl,
    cardJsonUrl: `${publicBase}/card.json`,
    expiresAt,
    expiresDays,
    maxActive,
    replacedCardIds: cardsToReplace,
    card: cardPayload
  });
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cleanupExpiredEcards(env, 100));
  },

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
