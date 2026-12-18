# AegisTube

A fast, modular YouTube ad-blocking, SponsorBlock skipping, media enhancement, and Web Audio DSP browser extension built with TypeScript, React 19, Tailwind CSS v4, and Vite 6.

---

## Table of Contents
1. [Features](#features)
2. [Project Structure](#project-structure)
3. [Installation & Building](#installation--building)
4. [Browser Target Packaging & Signing](#browser-target-packaging--signing)
5. [User Manual](#user-manual)
   - [Toolbar Popup Quick Controls](#1-toolbar-popup-quick-controls)
   - [SponsorBlock Skipping, Voting & Submissions](#2-sponsorblock-skipping-voting--submissions)
   - [Channel Whitelisting & Overrides](#3-channel-whitelisting--overrides)
   - [Media Engine, Hotkeys & Fallback Routing](#4-media-engine-hotkeys--fallback-routing)
   - [Web Audio Compressor & 5-Band EQ](#5-web-audio-compressor--5-band-eq)
   - [Network Rules, Subscriptions & Filter Compiler](#6-network-rules-subscriptions--filter-compiler)
   - [Zero-Knowledge E2EE Cloud Sync](#7-zero-knowledge-e2ee-cloud-sync)
   - [Zen Focus Layout & Config Backup](#8-zen-focus-layout--config-backup)
6. [Sync Microservices (Node.js & Rust)](#sync-microservices-nodejs--rust)
7. [Testing & CI](#testing--ci)
8. [Troubleshooting & Notes](#troubleshooting--notes)

---

## Features

- **Multi-Layer Ad Blocking:**
  - **Network Layer:** Static and dynamic Chrome `declarativeNetRequest` rulesets (`chrome-mv3`, `firefox-mv3`) plus a live `webRequestBlocking` engine (`firefox-mv2`).
  - **Main-World `document_start` Interceptor:** Runs in `"world": "MAIN"` (with synchronous MV2/Safari external preload fallback) to prune `adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`, `enforcementMessageViewModel`, and promoted feed items from `ytInitialPlayerResponse`, `ytInitialData`, `fetch`, `XHR`, and `JSON.parse`.
  - **SSAI Manifest & Binary Cue Handling:** Strips HLS `.m3u8` ad cues (`CUE-OUT`, `DATERANGE`, `&oad=`) and DASH `.mpd` ad `<Period>`s, inspects ISO BMFF `emsg` SCTE-35 boxes in `SourceBuffer.appendBuffer`, and monitors player telemetry (`getAdState`, `video_id`, duration anomalies).
  - **ABP / uBO Filter Compiler & Subscriptions:** Compiles network block/`@@allow` rules, `$options`, CSS cosmetics (`##`, `#@#` exceptions), procedural filters (`:has-text()`, `:xpath()`), allowlisted declarative scriptlets (`##+js(...)`), and 12-hour auto-updating remote filter lists stored in IndexedDB.
- **Full SponsorBlock Integration:**
  - Privacy-preserving SHA-256 4-character prefix lookups backed by an L1 in-memory + L2 IndexedDB LRU cache.
  - Seek-bar colored segment markers, Shadow DOM skip/undo/vote toasts, view-count pings, an in-player SponsorBlock Studio drawer for marking & submitting new segments, and private contributor UserID management.
- **Channel Whitelisting & Per-Channel Rules:** Automatic SPA channel detection (`UC...` / `@handle`), 1-click popup whitelisting, and per-channel ad/SponsorBlock/playback-speed overrides.
- **Media Engine & Player Utilities:** `MediaSource` codec filter (`Auto`, `VP9`, `AV1`, `H.264`), automatic resolution locking, `0.25x–16x` speed pill + `Shift+Wheel` + `[` / `]` / `\` hotkeys, PNG frame screenshot capture, Picture-in-Picture, Background Tab Pause prevention, and Alternative Frontend Fallback (`Invidious` / `Piped` / `youtube-nocookie.com`).
- **Web Audio DSP:** Real-time Dynamics Compressor (threshold, ratio, makeup gain) and 5-Band Parametric Equalizer (`60 Hz`, `230 Hz`, `910 Hz`, `3.6 kHz`, `14 kHz`) with presets.
- **Zero-Knowledge E2EE Cloud Sync:** Local PBKDF2 (250k iterations) + AES-256-GCM encryption synced with included Node.js/Fastify or Rust/Axum servers.
- **Internationalization:** Localized in English (`en`), Spanish (`es`), and Japanese (`ja`) via `_locales`.

---

## Project Structure

```text
aegistube/
├── .github/workflows/ci.yml
├── public/
│   ├── _locales/{en,es,ja}/messages.json
│   ├── rules/network-rules.json
│   ├── content.css
│   └── manifest.json
├── scripts/
│   ├── build-safari.sh
│   ├── crx3-builder.mjs
│   ├── package-targets.mjs
│   ├── release-packages.mjs
│   └── sign-firefox.mjs
├── src/
│   ├── background/
│   │   ├── filter-compiler.ts
│   │   ├── ruleset-manager.ts
│   │   ├── service-worker.ts
│   │   ├── sponsorblock-client.ts
│   │   ├── subscription-manager.ts
│   │   ├── sync-client.ts
│   │   └── telemetry-engine.ts
│   ├── content/
│   │   ├── ad-guard-engine.ts
│   │   ├── audio-enhancer.ts
│   │   ├── channel-detector.ts
│   │   ├── index.ts
│   │   ├── main-world-bridge.ts
│   │   ├── player-tools.ts
│   │   ├── procedural-cosmetic.ts
│   │   ├── shadow-hud.ts
│   │   └── sponsor-skip-engine.ts
│   ├── main-world/
│   │   ├── index.ts
│   │   ├── json-pruner.ts
│   │   ├── media-controller.ts
│   │   ├── network-interceptor.ts
│   │   ├── scriptlet-runner.ts
│   │   ├── ssai-heuristic.ts
│   │   └── ssai-stream-stripper.ts
│   ├── shared/
│   │   ├── constants.ts
│   │   ├── crypto.ts
│   │   ├── e2ee-sync.ts
│   │   ├── i18n.ts
│   │   ├── idb-cache.ts
│   │   ├── storage.ts
│   │   ├── types.ts
│   │   └── youtube.ts
│   ├── ui/
│   │   ├── components/
│   │   ├── options/
│   │   ├── popup/
│   │   ├── store/useAppStore.ts
│   │   └── styles/index.css
│   └── global.d.ts
├── sync-server/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── main.rs
│       └── main.ts
├── tests/
│   ├── *.test.ts
│   └── e2e/extension-lifecycle.spec.ts
├── Cargo.toml
├── package.json
├── playwright.config.ts
├── release.config.json
├── tsconfig.json
├── vite.config.ts
├── vite.background.config.ts
├── vite.content.config.ts
├── vite.main-world.config.ts
├── vitest.config.ts
└── README.md
```

---

## Installation & Building

### Prerequisites
- **Node.js** v20+ (v22 recommended)
- **npm**
- **Rust / Cargo** (optional, only if running the Rust sync server)

### 1. Install Dependencies & Build Unpacked Extension
```bash
cd aegistube
npm install
npm run build
```
This compiles standalone IIFE bundles for `background.js`, `content.js`, and `main-world.js`, plus the React popup/options pages into `dist/`.

### 2. Load Unpacked into Chromium (Chrome, Brave, Edge, Vivaldi)
1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** (top-left).
4. Select `aegistube/dist` (or `aegistube/build-artifacts/chrome-mv3`).

### 3. Load Temporary Add-on in Firefox
1. Run `npm run build:targets`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select `manifest.json` inside `build-artifacts/firefox-mv3/` or `build-artifacts/firefox-mv2/`.

---

## Browser Target Packaging & Signing

### Generate All 4 Browser Targets + Signed CRX3 & Archives
```bash
npm run release:packages
```
- **`build-artifacts/`**: Unpacked folders for `chrome-mv3`, `firefox-mv3`, `firefox-mv2`, and `safari-web-extension`.
- **`release/`**: Versioned `.zip` / `.xpi` archives, a signed Chrome **CRX3** (`aegistube-chrome-mv3-v1.0.0.crx`) signed with `keys/chrome-mv3.pem`, `checksums.sha256.txt`, Chrome `updates.xml`, and Firefox `updates.json`.

Before publishing self-hosted updates, edit `release.config.json` with your real download URL and Chrome Extension ID (or let `release-packages.mjs` derive the Chrome ID automatically from `keys/chrome-mv3.pem`). Back up `keys/chrome-mv3.pem` privately so your Chrome Extension ID stays constant across updates.

### Sign Firefox `.xpi` Packages via Mozilla AMO (Optional)
Standard release Firefox requires signed `.xpi` packages. Obtain API keys from Mozilla Add-ons and run:
```bash
AMO_JWT_ISSUER="your-issuer" AMO_JWT_SECRET="your-secret" npm run sign:firefox
```

### Convert Safari Web Extension (macOS + Xcode Required)
```bash
bash scripts/build-safari.sh
```

---

## User Manual

### 1. Toolbar Popup Quick Controls
- **Master Switch:** Enable or pause all filtering and scripts globally.
- **Telemetry Counters:** View total ads neutralized, sponsors skipped, and cumulative time saved.
- **Channel Quick Whitelist:** When watching a video, click **Whitelist** to allow ads/disable SponsorBlock on that specific creator.
- **Quick Media Bar:** Switch preferred resolution, video codec (`Auto`, `VP9`, `AV1`, `H.264`), and default playback speed.

### 2. SponsorBlock Skipping, Voting & Submissions
- **Timeline Markers & Toasts:** Colored bars appear on the seek bar. Skipped segments show a bottom-right Shadow DOM toast with **Undo**, **▲ (Upvote)**, and **▼ (Downvote)** buttons.
- **In-Player SponsorBlock Studio:** Click the shield icon in YouTube's bottom-right player bar to capture start/end timestamps (`Now`), pick a category/action (`skip` or `mute`), submit new segments, or jump/vote on existing segments.
- **Private UserID:** Manage, copy, or import your contributor UserID under **Control Studio → SponsorBlock**.

### 3. Channel Whitelisting & Overrides
Under **Control Studio → Channels**, add channels by ID (`UC...`) or handle (`@username`) and configure:
- **Allow Ads** (`whitelisted`)
- **Disable SponsorBlock**
- **Per-Channel Playback Speed** (`1.0x` to `2.0x`)

### 4. Media Engine, Hotkeys & Fallback Routing
Under **Control Studio → Media Engine**:
- **Preferred Quality & Codec:** Lock video resolution and filter `MediaSource` codec negotiation (`VP9`, `AV1`, `H.264`).
- **Speed Controls:** Set default speed (`0.25x–4.0x`), lock rate across videos, enable `Shift + Scroll Wheel` scrubbing (`0.1x` steps), or scroll directly on the player bar speed pill.
- **Hotkeys & Tools:** `[` (`-0.25x`), `]` (`+0.25x`), `\` (`1.0x`), **Camera** button (saves full-resolution PNG frame), **PiP** button (Picture-in-Picture), and **Prevent Background Tab Pause**.
- **Alternative Frontend Fallback:** Automatically redirect or display a prompt to open blocked/age-gated videos in **Invidious**, **Piped**, or **`youtube-nocookie.com`**.

### 5. Web Audio Compressor & 5-Band EQ
Under **Control Studio → Audio DSP**:
- **Dynamics Compressor:** Adjust Threshold (`-50` to `-5 dB`), Ratio (`1:1` to `20:1`), and Output Gain (`0.5x` to `2.5x`).
- **5-Band Parametric EQ:** Adjust `60 Hz`, `230 Hz`, `910 Hz`, `3.6 kHz`, and `14 kHz` (`-12 dB` to `+12 dB`) or apply presets (`Flat`, `Vocal Clarity`, `Bass Boost`, `Podcast`, `Cinema`).

### 6. Network Rules, Subscriptions & Filter Compiler
Under **Control Studio → Network Rules**:
- Toggle **Core DeclarativeNetRequest Ruleset**, **Main-World JSON Payload Pruner**, **SSAI Manifest Stream Stripper**, and **Procedural & Anti-Adblock Scanner**.
- **Remote Filter-List Subscriptions:** Add external filter URLs (cached in IndexedDB, auto-refreshed every 12 hours and on stale startup) and click **Sync All Lists**.
- **ABP / uBO Filter Compiler:** Paste custom network rules (`||domain^$xhr,script`), exceptions (`@@||...`), cosmetics (`##selector`, `#@#selector`), procedural filters (`:has-text()`, `:xpath()`), and scriptlets (`##+js(set-constant, ...)`), then click **Compile & Apply Ruleset** to inspect live diagnostics.

### 7. Zero-Knowledge E2EE Cloud Sync
Under **Control Studio → Cloud Sync**:
- Enter your sync server URL, generate or enter a Sync Profile ID, and enter a secret passphrase (minimum 8 characters).
- Click **Push Encrypted Snapshot** or **Pull & Decrypt**, or enable 30-minute automatic background sync. Passphrases never leave your browser; data is encrypted locally with PBKDF2 (250k iterations) + AES-256-GCM.

### 8. Zen Focus Layout & Config Backup
- **Zen Layout:** Independently hide YouTube Shorts, comments, up-next recommendations, or the homepage feed.
- **Export / Import Config:** Back up settings as JSON from the Control Studio header. Imported partial or legacy JSON files are safely normalized against current defaults.

---

## Sync Microservices (Node.js & Rust)

Both servers expose `GET /health`, `POST /sync/push`, and `GET /sync/pull?client_id=...` on port `8080` with Bearer token verification, `409 Conflict` timestamp checks, and atomic disk persistence (`data/sync-store.json`).

### Node.js / Fastify
```bash
cd sync-server
npm install
npm run dev
```

### Rust / Axum
```bash
cargo run --release
```

---

## Testing & CI

### Unit Tests (Vitest — 13 Suites)
```bash
npm run test:unit
```

### End-to-End Tests (Playwright)
```bash
npx playwright install chromium
npm run test:e2e
```
*(On headless Linux environments, run with `xvfb-run --auto-servernum npm run test:e2e`.)*

### GitHub Actions CI
`.github/workflows/ci.yml` runs on pushes/PRs to `main`/`master`:
1. Type-checks, packages all 4 browser targets + CRX3, runs Vitest unit tests, runs Playwright E2E tests under `xvfb-run`, and archives release & unpacked artifacts.
2. Type-checks and builds `sync-server` (Node/Fastify).
3. Runs `cargo check` on the Rust/Axum sync server.

---

## Troubleshooting & Notes

- **Chrome Web Store Policy:** Extensions that block YouTube ads are not permitted on the public Chrome Web Store; use unpacked loading or the self-hosted `.crx`/`.zip` releases.
- **YouTube Updates:** When YouTube modifies DOM selectors or player obfuscations, use **Remote Filter-List Subscriptions** or custom compiler rules to update filtering without waiting for a new build.
- **Unlabeled SSAI Streams:** Manifest stripping (`HLS`/`DASH`) and binary `emsg` inspection remove marked SSAI ads cleanly. If YouTube stitches ad frames into a single unlabeled binary stream without cues, the extension falls back to player telemetry heuristics (`getAdState`, `video_id`, duration anomaly), muting, and playback acceleration.