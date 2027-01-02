# Central Command

**A launcher that learns when you open what.** It puts the tools you usually open at this hour first, and turns the ones you open together into one click.

## What It Does

Central Command keeps tools (URLs, local paths, app protocols), quick links, preset packs, launch history, and daily runbook notes in one place. Launch faster, organize by workflow, and keep the day moving.

## Features

- **Right Now** — Suggests the tools you usually open around this time, after three separate days of use. Notices groups you open together and offers to save them as a routine. All of it is worked out in your browser from a launch log that is never sent anywhere
- **Routines** — Open several tools in order with one click. Browsers allow one new tab per click unless you allow pop-ups for the site, so the rest are offered one at a time
- **Import bookmarks** — Start from the HTML file your browser exports. Pick folders; each becomes a category, and repeats are left out
- **Command deck** — Full grid with search, category filters, and pinned tools
- **Tool Registry** — Add, edit, and manage tools with custom URLs, icons, and shortcuts
- **Category pages** — Sports, Games, Writing, Productivity, Agents, Music (Rolling Stone 500 → Spotify), and more
- **Repo status** — `status.html` lists sites that are down, failing checks and open pull requests across your GitHub repos, and adds any live site to the deck. It reads the daily feed from [portfolio-ops](https://github.com/hondoentertainment/portfolio-ops) and keeps the last copy for offline use
- **Starter packs** — Apply preset packs to quickly populate your deck
- **Recent history** — Track recent launches for quick re-access
- **Runbook** — Daily notes and runbook-style text stored locally
- **PWA** — Installable; add to home screen and use offline
- **Keyboard shortcuts** — Ctrl+letter for pinned tools (e.g. Ctrl+G, Ctrl+S)

## Automatic Backup Loading

- **`backup.json`** — Optional. Without it a new visitor gets the default starter pack. Place a `backup.json` file in the project root (same format as Export backup). On first visit when storage is empty, the app auto-loads it. Add the file and deploy.
- **`?import=URL`** — Add `?import=https://example.com/backup.json` to the URL to fetch and import from a remote JSON file. Clears the query after import.

## Running Locally

Static site — use any HTTP server. For parity with **Vercel extensionless URLs** (`/music`, `/registry`, …), use the bundled config:

```bash
npm run dev
# same as: npx serve . -p 3000  (loads serve.json from the project root)
```

`serve.json` defines rewrites that mirror `vercel.json`. Plain `python -m http.server` only serves `*.html` paths unless you add your own routing.

**Note:** Save `serve.json` as UTF-8 **without BOM**. A BOM breaks the `serve` CLI JSON parser.

### Cross-Device Sync (Firebase)

To enable cloud sync across devices:

1. Copy `config/firebase.config.example.js` to `firebase.config.local.js` (in project root) or `config/firebase.config.local.js`
2. Create a Firebase project at [console.firebase.google.com](https://console.firebase.google.com)
3. Add a web app and copy the config values into `firebase.config.local.js`
4. Enable **Anonymous Auth** (or Email/Password) in Firebase Authentication
5. Create a Firestore database
6. Set Firestore rules so users can read/write only their own data. See `firestore.rules.example` (one document per user at `users/{userId}`):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

Data (tools, notes, launch history) syncs to `users/{uid}/` in Firestore. **Offline persistence** is enabled: writes go to the local cache when offline and sync automatically when back online. Do not commit `firebase.config.local.js` (it is gitignored).

**Deploy with Firebase from env**: Set these env vars in Vercel (Project → Settings → Environment Variables) or GitHub Actions secrets: `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`. Run `node scripts/build-firebase-config.js` before deploy to generate `config/firebase.config.generated.js`. The loader tries generated first, then local. Vercel runs the script via `buildCommand`; GitHub Actions runs it in the deploy workflow.

## Install as PWA

Visit the deployed site and use your browser's **Add to home screen** (or **Install app**) option. Available when visiting the production URL.

## Production

**URLs:** [GitHub Pages](https://hondoentertainment.github.io/central-command/) · [Vercel](https://central-command-self.vercel.app/)

Deploys to GitHub Pages (on push to `master`) and Vercel. On **Vercel**, `vercel.json` rewrites map extensionless paths to the matching `*.html` files (same rules as local `serve.json`). The Vercel **install** step uses `npm ci --omit=dev` so Playwright (a devDependency) is not installed on the edge network—this avoids install timeouts from browser downloads. Local development and CI should use a full `npm install` for tests.

### Deploy on push (Vercel)

To have every push to `master` update the live Vercel site automatically:

1. In [Vercel Dashboard](https://vercel.com) → your project → **Settings** → **Git**
2. Ensure the GitHub repo is connected and **Production Branch** is set to `master`
3. Pushes to `master` will trigger a production deploy; other branches get preview URLs

## Tech

- **Vanilla JS**, ES modules, no framework
- Static HTML/CSS/JS; no app bundler or compile step
- Optional **deploy-time** script: `node scripts/build-firebase-config.js` emits `config/firebase.config.generated.js` from environment variables (used by Vercel `buildCommand` and the GitHub Pages workflow)
- Deploys as a static site to GitHub Pages and Vercel

## Tests & CI

- **Unit tests:** `npm test` (runs `tests/*.test.js` with Node).
- **E2E tests:** `npm run test:e2e` (Playwright; starts a static server automatically).

On every pull request, and on pushes to `main`, `master` and the default branch `codex/recommend-next-steps-for-site`, the **CI** workflow runs lint, unit and E2E tests (see `.github/workflows/ci.yml`). Deploy workflows (GitHub Pages, Vercel) run after you push.

## E2E Tests

Playwright E2E tests live in `e2e/`. Run:

```bash
npm run test:e2e
```

For debugging with the UI:

```bash
npm run test:e2e:ui
```

To use a Chromium that is already installed, set `CHROMIUM_PATH=/path/to/chromium`.

Tests start a static server (`npx serve . -p 3000`) automatically. Ensure port 3000 is free, or run `npm run dev` first — Playwright will reuse an existing server. Fixture data is in `e2e/fixtures/sample-backup.json`.

## Project Structure

| Path | Purpose |
|------|---------|
| `app.js` | Main entry, state, render loop, event handlers |
| `index.html` | Shell, hero, spotlight, command deck |
| `lib/` | `tool-model.js`, `storage.js`, `icons.js`, `nav.js`, `category-hub-page.js` |
| `serve.json` | Local static-server rewrites (aligned with `vercel.json`) |
| `lib/patterns.js` | Finds habits and routines in the launch log |
| `lib/right-now.js` | The Right Now panel, routines and bookmark import |
| `data/presets.js` | Preset packs, category options, tool factory |
| `*.html` | Category pages (sports, games, writing, music, etc.) |
| `manifest.json` | PWA manifest |
