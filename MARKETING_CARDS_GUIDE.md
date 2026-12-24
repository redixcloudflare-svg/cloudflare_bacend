# Invitation Card Maker — Guide for Adding Cloud Cards & Categories

Welcome! This step-by-step guide safely add new invitation cards, animated cards, stickers, and seasonal categories to the live app via Cloudflare.

Live backend URL: `https://invitation-card-maker-api.redixcloudflare.workers.dev`

---

## How It Works (The 30-Second Overview)

1. Card artwork (`.webp` images) and card lists (`.json` files) live in this GitHub repository (`cloudflare_bacend`).
2. Whenever you upload/edit files and save (**commit**) to the `main` branch, **GitHub Actions automatically checks your JSON files and deploys them live to Cloudflare** in about **1 minute**.
3. The Android app fetches the updated card list automatically — **no app update on Google Play is needed** to add new cards!

---

## Step 1: Get & Fetch the GitHub Repository First

This repository (`https://github.com/redixcloudflare-svg/cloudflare_bacend`) is **public** (anyone can view/clone it), and to **upload or push changes**, make sure the admin has added your GitHub account as a **Collaborator**.

> **Security Rule (Public Repo):** Never upload `.dev.vars`, API tokens, or secret keys to this repository! Only add card images (`public/`), catalog JSONs (`public/catalog/`), and stickers (`public/stickers/`).

Pick whichever option you prefer to download (`clone`) and update (`fetch` / `pull`) the repo first:

### Option A: Git Command Line (Terminal / VS Code)

**First time only (Clone the repo onto your computer):**
```bash
git clone https://github.com/redixcloudflare-svg/cloudflare_bacend.git
cd cloudflare_bacend
```

**Every time before you start adding cards (Always fetch & pull latest updates first!):**
```bash
git checkout main
git fetch origin
git pull origin main
```

### Option B: GitHub Desktop (No Terminal Commands)
1. Install **GitHub Desktop** ([desktop.github.com](https://desktop.github.com/)) and sign in.
2. First time only: **File -> Clone repository...** -> choose **`redixcloudflare-svg/cloudflare_bacend`** (`main` branch).
3. Every time before editing: click **Fetch origin** (top right), then click **Pull origin** if new updates exist, then click **Show in Explorer** to open your local folder.

### Option C: GitHub Website (Browser Only — No Install)
Open `https://github.com/redixcloudflare-svg/cloudflare_bacend` in your browser and confirm the branch selector at top-left says **`main`**.

---

## Step 2: Prepare Your Card Images (`.webp` Format)

Every standard card needs **2 image files** exported in **`.webp`** format:

| File Type | Recommended Size | What Should Be Inside | Naming Example |
|---|---|---|---|
| **Preview Image** | `600 x 836 px` | The finished sample card (with sample text/design so users see what it looks like in the grid). | `christmas_card_6_preview.webp` |
| **Background Image** | `1440 x 2011 px` | **Clean artwork only** (without the editable text baked in, because the app places editable text fields on top). | `christmas_card_6_back.webp` |
| **Category Banner** *(only if adding a new category)* | `480 x 544 px` | Category tile background for Home -> Popular Categories. | `eid_bg.webp` |

### Rules for Image Filenames
- Use **only lowercase letters (`a-z`), numbers (`0-9`), and underscores (`_`)**.
- **No spaces, no uppercase letters, no hyphens (`-`)**.
  - Good: `wedding_card_4_preview.webp`, `wedding_card_4_back.webp`
  - Bad: `Wedding Card 4.png`, `wedding-card-4.webp`

### Where to Save Images
- Standard cards: `public/cards/`
- Animated `.webp` cards: `public/cards/animatedcards/`
- Category banners: `public/categories/`
- Stickers: `public/stickers/<folder>/`

---

## Step 3: Pick the Right `.json` Catalog File

Open `public/catalog/` and pick the `.json` file where your card should appear:

| Where You Want the Card to Appear in the App | File to Edit (`public/catalog/`) |
|---|---|
| **Home -> Trending Now** & **Trending Tab** | `trending.json` |
| **Birthday** *(category tile)* | `birthday_card.json` (or `birthday_main.json` / `kids_birthday_card.json` / `birthday_invites.json`) |
| **Folded Birthday Cards (4-page)** | `folded_birthday_card.json` |
| **Wedding** *(category tile)* | `wedding_card.json` *(or `wedding_main.json` for main Wedding hub)* |
| **Engagement** / **Anniversary** / **Party** | `engagement_card.json` / `anniversary_card.json` / `party_card.json` |
| **Baby Shower** / **Gender Reveal** / **Birth** | `babyshower_card.json` / `gender_reveal.json` / `birth_card.json` *(or `baby_main.json`)* |
| **New House / Housewarming** | `housewarming_card.json` |
| **Christmas** *(Seasonal Category)* | `christmas_card.json` |
| **Baptism** *(Seasonal Category)* | `baptism_card.json` |
| **Stickers** | `stickers.json` |

> **Note:** All built-in category `.json` files above already exist in `public/catalog/`! Just open the file you want and add your card objects inside `"cards": [ ... ]`. (You only need to create a brand-new `.json` file if you launch a new seasonal category like `eid_card.json`.)

---

## Step 4: Add Your Card Entry to the `.json` File

Every `.json` catalog file has this outer structure:

```json
{
  "version": 10,
  "updatedAt": "2026-12-24T12:00:00Z",
  "category": "trending",
  "cards": [
    { ...card 1... },
    { ...card 2... }
  ]
}
```

### IMPORTANT: Always Bump `version`!
Whenever you add, remove, or edit any card inside a `.json` file:
1. Increase `"version"` by **+1** (for example `9` -> `10`). The app uses `version` to know new cards are available.
2. Update `"updatedAt"` to today's date/time in ISO UTC format (`YYYY-MM-DDTHH:MM:SSZ`).

---

### Copy-Paste Template A: Standard Editable Card

Paste this object inside the `"cards": [ ... ]` array (remember to put a comma `,` between card objects, and **no comma** after the last card or last field!):

```json
{
  "id": "wedding_card_4",
  "title": "Royal Floral Wedding",
  "category": "wedding_card",
  "subCategory": "Wedding",
  "tags": ["wedding", "floral", "gold", "pink", "elegant"],
  "isTrending": false,
  "isPremium": false,
  "previewPath": "/cards/wedding_card_4_preview.webp",
  "backPath": "/cards/wedding_card_4_back.webp",
  "width": 1440,
  "height": 2011,
  "defaultTextColor": "#4A2C2A",
  "presetId": "wedding_royal_floral_4",
  "textFields": [
    {
      "key": "header",
      "text": "Together with their families",
      "xRatio": 0.5,
      "yRatio": 0.28,
      "fontSizeSp": 14,
      "fontName": "Montserrat Regular.ttf",
      "color": "#4A2C2A"
    },
    {
      "key": "names",
      "text": "Sophia & Liam",
      "xRatio": 0.5,
      "yRatio": 0.40,
      "fontSizeSp": 36,
      "fontName": "Great Vibes Regular.ttf",
      "color": "#B8860B"
    },
    {
      "key": "date_venue",
      "text": "Saturday, May 16, 2027 at 5:00 PM\nGrand Rose Garden",
      "xRatio": 0.5,
      "yRatio": 0.65,
      "fontSizeSp": 15,
      "fontName": "Alegreya Regular.ttf",
      "color": "#4A2C2A"
    }
  ]
}
```

### Copy-Paste Template B: Animated `.webp` Card

Put both `_preview.webp` and `_back.webp` animated WebP files inside `public/cards/animatedcards/`, and set `"isAnimated": true`:

```json
{
  "id": "birthday_animated_card_2",
  "title": "Golden Sparkle Birthday",
  "category": "birthday_main",
  "subCategory": "Animated",
  "tags": ["birthday", "animated", "gold", "sparkle", "party"],
  "isTrending": false,
  "isPremium": false,
  "isAnimated": true,
  "previewPath": "/cards/animatedcards/birthday_animated_card_2_preview.webp",
  "backPath": "/cards/animatedcards/birthday_animated_card_2_back.webp",
  "width": 736,
  "height": 1055,
  "defaultTextColor": "#111111",
  "presetId": "birthday_animated_sparkle_2",
  "textFields": [
    {
      "key": "message",
      "text": "Wishing you a day full of joy\nand unforgettable memories!",
      "xRatio": 0.5,
      "yRatio": 0.76,
      "fontSizeSp": 15,
      "fontName": "Handlee Regular.ttf",
      "color": "#111111"
    }
  ]
}
```

### Copy-Paste Template C: Card With User Photo Placeholder (`photoFrame`)

Add `"photoFrame"` if the card has a slot where users insert their own photo:

```json
"photoFrame": {
  "xRatio": 0.5,
  "yRatio": 0.36,
  "widthRatio": 0.48,
  "heightRatio": 0.32,
  "shape": "circle",
  "cornerRadiusDp": 0,
  "behindOverlay": false,
  "placeholderLabel": "Add Photo"
}
```
- `"shape"` options: `"rect"`, `"circle"`, or `"round_rect"` (with `"cornerRadiusDp"`, e.g. `16`).
- `"behindOverlay": true` puts the user photo behind a transparent frame cutout inside `_back.webp`.

---

## Understanding Card Fields (Plain-English Cheat Sheet)

| Field | Required? | What It Means |
|---|---|---|
| `id` | Yes | Unique card ID across that file (e.g., `"christmas_card_6"`). Never reuse the same `id` twice. |
| `title` | Yes | Title shown in Search & eCard shares. |
| `category` | Yes | Category slug (e.g., `"christmas_card"`, `"birthday_main"`, `"folded_birthday_card"`). |
| `subCategory` | Optional | Short tag like `"Party"`, `"Animated"`, `"Holiday"`. |
| `tags` | Recommended | Lowercase search keywords + **color words** (like `"pink"`, `"gold"`, `"blue"`, `"white"`). **Search** and **Color Filters** read these tags! |
| `isTrending` | Yes | `true` or `false`. |
| `isPremium` | Yes | `false` = Free card, `true` = Pro/Premium card (shows crown badge). |
| `isFolded` | Optional | Set `true` only for 4-page folded cards. |
| `isAnimated` | Optional | Set `true` for animated `.webp` cards. |
| `previewPath` | Yes | Path starting with `/cards/...`. Must match your uploaded filename **exactly**. |
| `backPath` | Yes | Path starting with `/cards/...`. Must match your uploaded filename **exactly**. |
| `width`, `height` | Yes | Pixel dimensions of `_back.webp` (usually `1440` and `2011`). |
| `defaultTextColor` | Yes | Hex color used as primary fallback & color filter swatch (e.g., `"#DC4E92"`). |
| `textFields` | Yes | List of editable text boxes placed on top of `_back.webp`. |

### How `xRatio` and `yRatio` Position Text
Think of the card as a `0.0` to `1.0` percentage grid:
- **`xRatio` (Left to Right):**
  - `0.5` = dead center horizontally *(use `0.5` for almost all centered designs)*
  - `0.25` = left side
  - `0.75` = right side
- **`yRatio` (Top to Bottom):**
  - `0.1` = very top (10% down)
  - `0.5` = middle (50% down)
  - `0.85` = near bottom (85% down)
- **Line breaks:** Use `\n` inside `"text"` to start a new line (example: `"Saturday, June 5\n7:00 PM"`).

---

## Supported Font Names (Exact Spelling Required!)

The `fontName` field must match one of the bundled font files in `app/src/main/assets/` **character-for-character (including spaces, capitals, and `.ttf`)**:

- `Alegreya Bold.ttf`
- `Alegreya Regular.ttf`
- `Allura Regular.ttf`
- `Arial Regular.ttf`
- `Aurella.ttf`
- `Baroque Script Regular.ttf`
- `Beau Rivage Regular.ttf`
- `BioRhyme Bold.ttf`
- `BioRhyme Regular.ttf`
- `Dancing Script Bold.ttf`
- `Dancing Script Regular.ttf`
- `Engagement Regular.ttf`
- `Grand Hotel Regular.ttf`
- `Great Vibes Regular.ttf`
- `Gwendolyn Bold.ttf`
- `Gwendolyn Regular.ttf`
- `Habibi Regular.ttf`
- `Handlee Regular.ttf`
- `Inter Bold.ttf`
- `Inter Regular.ttf`
- `Kalam Regular.ttf`
- `Lobster Two Regular.ttf`
- `Lucida Calligraphy Italic.ttf`
- `Marko One regular.ttf` *(note lowercase `regular`)*
- `Montserrat Bold.ttf`
- `Montserrat Medium.ttf`
- `Montserrat Regular.ttf`
- `Oooh Baby Regular.ttf`
- `Pacifico Regular.ttf`
- `Roboto Bold.ttf`
- `Roboto Medium.ttf`
- `Roboto Regular.ttf`
- `SansitaSwashed.ttf`
- `Sniglet Regular.ttf`
- `Yellowtail Regular.ttf`

---

## Step 5: Push Changes & Publish Live

First, validate your edited `.json` file at [jsonlint.com](https://jsonlint.com/) to be 100% sure there are no missing quotes or extra trailing commas.

### If Using Git Command Line:
```bash
git status
git add .
git commit -m "feat: add new <category> cards"
git push origin main
```

> **What if `git push` says "rejected / fetch first"?**
> Someone else pushed new cards while you were editing! Run `git pull --rebase origin main`, double-check your `.json` file, and run `git push origin main` again.

### If Using GitHub Desktop:
1. Check your changed files on the left panel.
2. Enter a short commit message (e.g., `Add 2 new wedding cards`), click **Commit to main**, then click **Push origin**.

### If Using GitHub Website Only:
1. Go to `public/cards/` -> **Add file -> Upload files** -> drop your `.webp` images -> **Commit changes**.
2. Go to `public/catalog/<file>.json` -> **Pencil icon** -> paste card JSON & bump `"version"` -> **Commit changes** to `main`.

### Verify Auto-Deploy:
Open `https://github.com/redixcloudflare-svg/cloudflare_bacend/actions` (**Deploy Cloudflare Worker**) and wait ~1 minute until the green checkmark appears.

---

## Step 6: Refresh App Cache Immediately via Firebase Remote Config (`cloud_catalog_version`)

By default, the Android app caches cloud card lists & stickers locally (`24 hours` if unversioned, or up to `7 days` when versioned) so users do not waste data re-downloading the same list.

**Do this right after GitHub Actions finishes deploying so users see your new cards/stickers immediately:**
1. Open **Firebase Console -> Remote Config**.
2. Find the parameter **`cloud_catalog_version`** (integer).
3. Click **Edit** and increase the number by **+1** *(for example `1` -> `2`, or `2` -> `3`)*.
4. Click **Save** and then **Publish changes**.
5. Next time any user opens the app, their cache clears automatically and fetches your new cards immediately!

> **Important:** Updating `"version"` inside `.json` updates the catalog file metadata; bumping **`cloud_catalog_version`** in Firebase Remote Config forces existing users' apps to clear their local cache immediately.

---

## Step 7: Manage Home Categories & Seasonal Categories via Firebase Remote Config (`popular_categories_config`)

Home -> **Popular Categories** can be reordered, renamed, hidden, or extended with seasonal categories (like *Christmas*, *Baptism*, *Eid*) anytime from Firebase Remote Config **without releasing an app update**.

### Built-in Category IDs Already Supported
Use any of these `id` values in `popular_categories_config` to keep, reorder, rename, or hide built-in categories:
- `"upload"` (Upload Your Own — recommended to keep `order: 1`)
- `"birthday"`
- `"wedding"`
- `"engagement"`
- `"party"`
- `"baby_shower"`
- `"birth"`
- `"kids_birthday"`
- `"anniversary"`
- `"new_house"`

### Option A: Launch a Seasonal / New Cloud Category (Example: Christmas / Eid)
1. **Upload the banner image** (`480 x 544 px`, `.webp`) to `public/categories/` (for example `public/categories/christmas_bg.webp` or `eid_bg.webp`).
2. **Add cards inside** `public/catalog/<slug>.json` (for example `christmas_card.json` or `eid_card.json`, lowercase with underscores only) and push to `main`.
3. **Update `popular_categories_config` in Firebase Remote Config** (valid JSON array — test on [jsonlint.com](https://jsonlint.com/) before publishing!):

```json
[
  { "id": "upload", "enabled": true, "order": 1 },
  {
    "id": "christmas",
    "title": "Christmas",
    "subtitle": "Invitation",
    "titleI18n": { "en": "Christmas", "es": "Navidad" },
    "subtitleI18n": { "en": "Invitation", "es": "Invitaci\u00f3n" },
    "cardType": "christmas_card",
    "bgUrl": "/categories/christmas_bg.webp",
    "textColor": "#FFFFFF",
    "isCloudOnly": true,
    "enabled": true,
    "order": 2
  },
  { "id": "birthday", "enabled": true, "order": 3 },
  { "id": "wedding", "enabled": true, "order": 4 },
  { "id": "engagement", "enabled": true, "order": 5 },
  { "id": "party", "enabled": true, "order": 6 },
  { "id": "baby_shower", "enabled": true, "order": 7 },
  { "id": "birth", "enabled": true, "order": 8 },
  { "id": "kids_birthday", "enabled": true, "order": 9 },
  { "id": "anniversary", "enabled": true, "order": 10 },
  { "id": "new_house", "enabled": true, "order": 11 }
]
```

### Remote Config Category Fields Cheat Sheet
| Field | Meaning |
|---|---|
| `id` | Built-in id (e.g., `"birthday"`) or unique seasonal slug (e.g., `"christmas"`, `"eid"`). |
| `enabled` | `true` to show on Home, `false` to hide immediately (e.g., after a holiday ends!). |
| `order` | Display order (`1`, `2`, `3`...). Lowest number appears first. |
| `title`, `subtitle` | Display lines on the Home category tile. |
| `titleI18n`, `subtitleI18n` | Optional language translations (`"en"`, `"ar"`, `"es"`, `"fr"`, `"de"`, `"hi"`, `"ur"`, etc.). |
| `cardType` | Must match your `public/catalog/<cardType>.json` filename (without `.json`, e.g., `"christmas_card"`). |
| `bgUrl` | Path starting with `/categories/...` (e.g., `"/categories/christmas_bg.webp"`) or full `https://...` URL. |
| `textColor` | Hex text color on top of the banner (e.g., `"#FFFFFF"` or `"#111827"`). |
| `isCloudOnly` | Set `true` for seasonal / cloud-only categories. |

4. Click **Publish changes** in Firebase Console -> **Remote Config**.

---

## Pre-Commit Safety Checklist (Avoid Broken Builds!)

- [ ] Both `_preview.webp` and `_back.webp` files exist in `public/cards/` (exact lowercase filenames, `.webp` extension).
- [ ] Every card `id` is unique inside the JSON file.
- [ ] `"previewPath"` and `"backPath"` start with `/cards/` and match the uploaded filenames 100%.
- [ ] Valid JSON check passed (no missing quotes, no trailing `,` after the last item in `[...]` or `{...}`).
- [ ] `"version"` number inside the `.json` file was increased by `+1`.
- [ ] All `fontName` values match the exact list above (including `.ttf`).
- [ ] After pushing to `main`, GitHub **Actions -> Deploy Cloudflare Worker** shows a green checkmark.
- [ ] Bumped **`cloud_catalog_version`** (`+1`) in **Firebase Remote Config** and published changes so apps refresh immediately.

---

## Troubleshooting

- **GitHub Actions deploy failed (red X):** Usually a syntax typo (extra comma or missing quote) inside a `public/catalog/*.json` file. Check the error log in GitHub **Actions**, fix the JSON using [jsonlint.com](https://jsonlint.com/), and commit again.
- **Card shows blank image in app:** Check that `"previewPath"` / `"backPath"` spelling matches the `.webp` filename in `public/cards/` (case-sensitive!).
- **Wrong font appears in editor:** Check `"fontName"` spelling against the exact list above (e.g., `Marko One regular.ttf` has lowercase `regular`).
- **New cards or stickers not appearing yet:** Make sure GitHub Actions succeeded, `"version"` inside `.json` was bumped, **and** **`cloud_catalog_version`** was increased by `+1` and published in Firebase Remote Config.
- **Seasonal category not showing or wrong cards open:** Check `popular_categories_config` is valid JSON, `"enabled": true`, `"cardType"` matches `public/catalog/<cardType>.json`, and `"bgUrl"` matches the file in `public/categories/`.
