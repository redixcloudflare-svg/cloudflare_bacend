# Invitation Card Maker — Cloudflare Backend

Cloudflare Workers Static Assets + D1 backend serving paginated card catalogs (`/catalog/<category>.json`), static card artwork (`/cards/*.webp`), category banners (`/categories/*.webp`), and daily AI credit tracking (`/api/*`).

Live Worker URL: `https://invitation-card-maker-api.redixcloudflare.workers.dev`

> **Marketing & Design Team:** Follow the step-by-step beginner guide in [MARKETING_CARDS_GUIDE.md](MARKETING_CARDS_GUIDE.md) to add new cards, animated cards, stickers, and seasonal categories.

---

## 1. One-Time GitHub Auto-Deploy Setup

Pushing to `main` automatically validates all catalog JSON files and deploys to Cloudflare via `.github/workflows/deploy.yml`.

Add these **2 Repository Secrets** in GitHub (**Repo -> Settings -> Secrets and variables -> Actions -> New repository secret**):

| Secret Name | Value / How to Get |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare Dashboard (project Cloudflare account) -> **My Profile -> API Tokens -> Create Token** -> use **Edit Cloudflare Workers** template, and ensure **D1:Edit** + **Account Settings:Read** permissions are included. |
| `CLOUDFLARE_ACCOUNT_ID` | `9d98d1e6cbce13d8842e226f3c048893` |

*(You can also trigger a manual run anytime from the GitHub **Actions** tab -> **Deploy Cloudflare Worker** -> **Run workflow**.)*

---

## 2. Team Workflow (Adding / Updating Cards)

1. Always pull latest changes before editing:
   ```bash
   git pull origin main
   ```
2. Add optimized `.webp` artwork inside `public/cards/` (or category banners inside `public/categories/`):
   - Card preview (`*_preview.webp`): `600x836`
   - Card editor background (`*_back.webp`): `1440x2011`
   - Category card banner (`*_bg.webp`): `480x544`
3. Update or create the catalog file in `public/catalog/<category>.json`:
   - Category/file names must use lowercase `a-z`, `0-9`, and `_` only (for example `christmas_card.json`, `baptism_card.json`, `eid_card.json`).
   - For 4-page folded cards, set `"isFolded": true` and `"category": "folded_birthday_card"`.
4. Commit and push to `main` — GitHub Actions automatically validates the JSON and deploys to Cloudflare:
   ```bash
   git add .
   git commit -m "feat: add new <category> cards"
   git push origin main
   ```

---

## 3. Local Development & Manual CLI Commands

```bash
npm install
```

Create a local `.dev.vars` file (never commit `.dev.vars` to Git):
```env
APP_SIGNING_SECRET=<same-hmac-secret-as-android-app>
```

Run locally or manually:
```bash
npm run dev                  # Local Wrangler dev server
npm run deploy               # Manual deploy to Cloudflare
npm run db:migrate:remote    # Run only when new files are added in migrations/
```

*(On Windows PowerShell if `npx` script execution is blocked, run `.\node_modules\.bin\wrangler.cmd deploy`.)*
