# AegisTube

A lightweight, high-performance browser extension to block YouTube ads, skip sponsored segments using SponsorBlock, normalize audio, and remove distractions.

---

## Table of Contents
1. [Features](#features)
2. [Project Structure](#project-structure)
3. [Installation Guide](#installation-guide)
4. [User Manual](#user-manual)
   - [Toolbar Popup Quick Controls](#1-toolbar-popup-quick-controls)
   - [Sponsor Skipping & Visual Markers](#2-sponsor-skipping--visual-markers)
   - [Audio Normalization](#3-audio-normalization)
   - [Distraction-Free Mode](#4-distraction-free-mode)
   - [Custom Network Filtering](#5-custom-network-filtering)
   - [Config Import & Export](#6-config-import--export)
5. [Developer Guide](#developer-guide)
   - [Building from Source](#building-from-source)
   - [Running Tests](#running-tests)
   - [Local Sync Server](#local-sync-server)
6. [Troubleshooting & FAQ](#troubleshooting--faq)

---

## Features

- **Ad Blocking:** Neutralizes banner ads, feed placements, overlays, and video ad streams using Manifest V3 declarative net rules and DOM mutation monitoring.
- **SponsorBlock Skipping:** Automatically skips paid promos, intros, outro endcards, and self-promotion using crowd-sourced timestamps with privacy-preserving k-anonymity lookups.
- **Dynamic Audio Normalization:** Real-time Web Audio API dynamic range compression to eliminate sudden loud bursts while boosting quiet dialogue.
- **Zen Focus Tweaks:** Toggles to hide YouTube Shorts, comments, watch-next recommendations, and the algorithmic home feed.
- **Local Analytics:** Tracks total ads blocked, segments skipped, and estimated time saved completely on-device.

---

## Project Structure

```text
aegistube/
├── public/               # Manifest, CSS stylesheets, static rulesets
├── src/                  # Source code
│   ├── background/       # Service workers, ruleset manager, telemetry
│   ├── content/          # Content scripts, audio normalizer, shadow HUD
│   ├── shared/           # Storage, crypto, constants, IndexedDB cache
│   └── ui/               # React popup and options dashboard
├── sync-server/          # Optional local sync microservice
├── tests/                # Vitest unit tests and Playwright E2E suites
└── package.json
```

---

## Installation Guide

### Prerequisites
- Node.js (v20 or higher)
- npm
- Chromium-based browser (Google Chrome, Brave, Microsoft Edge, Opera, Vivaldi)

### Building the Extension
1. Open a terminal inside the project directory:
   ```bash
   cd aegistube
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Compile the production bundle:
   ```bash
   npm run build
   ```
   This generates an optimized, unpacked extension folder inside `dist/`.

### Loading into Your Browser
1. In your Chromium-based browser, navigate to the extensions management page:
   ```text
   chrome://extensions
   ```
2. Toggle **Developer mode** on in the top-right corner.
3. Click the **Load unpacked** button in the top-left corner.
4. Select the generated **`dist`** folder located inside `aegistube/dist`.
5. Pin the AegisTube shield icon to your browser toolbar for quick access.

---

## User Manual

### 1. Toolbar Popup Quick Controls
Click the AegisTube icon in your browser toolbar while on YouTube to open the quick controller:
- **Master Power Switch (Top-Right):** Instantly enable or disable all extension hooks and network rules.
- **Telemetry Cards:** Displays total ads neutralized, sponsor segments skipped, and cumulative time saved.
- **Quick Toggles:**
  - *Ad Guard & Auto-Skip:* Enables banner hiding, automatic skip-clicking, and video ad acceleration.
  - *SponsorBlock Engine:* Enables timestamp-based skipping for sponsor segments.
  - *Audio Loudness Normalizer:* Enables real-time dynamics compression on the active video.
  - *Hide YouTube Shorts:* Instantly hides Shorts shelves and navigation entries.
- **Full Studio Link:** Opens the comprehensive options dashboard.

---

### 2. Sponsor Skipping & Visual Markers
AegisTube queries the SponsorBlock database using cryptographic k-anonymity (SHA-256 prefix matching), ensuring the server never receives your exact video ID:
- **Timeline Seekbar Markers:** Segment categories (Sponsor, Intro, Self-Promo, Outro) appear directly on YouTube's playback bar in distinct colors.
- **Auto-Skip Action:** When video playback enters a flagged segment, the player automatically seeks to the end of the segment.
- **Undo Toast:** When a segment is skipped, a notification toast appears in the bottom-right corner with an **Undo** button to revert back to your previous timestamp if desired.
- **Category Customization:** In the **Options Page → SponsorBlock** tab, you can individually enable or disable specific categories (e.g., skip paid sponsors, but keep intros).

---

### 3. Audio Normalization
For videos with uneven audio or loud volume jumps:
1. Open **Options Page → Audio DSP** (or toggle it directly from the popup).
2. Adjust the audio parameters to your preference:
   - **Threshold (-50 dB to -5 dB):** The decibel level where compression begins. Lower values compress more aggressively.
   - **Ratio (1:1 to 20:1):** How much gain reduction is applied once the threshold is crossed.
   - **Output Gain (0.5x to 2.5x):** Post-compression volume makeup multiplier.

---

### 4. Distraction-Free Mode
Under **Options Page → Zen Layout**, customize your visual viewing environment:
- **Hide Shorts Everywhere:** Removes Shorts shelves on home/subscription feeds and hides the Shorts tab from the sidebar.
- **Hide Comments Section:** Hides comment threads beneath videos.
- **Hide Up-Next Sidebar:** Hides related video recommendations next to the video player.
- **Zen Homepage:** Replaces YouTube's algorithmic recommendation grid on the homepage with a blank, distraction-free view.

---

### 5. Custom Network Filtering
Under **Options Page → Network Rules**:
- **Core Ruleset:** Uses browser-level `declarativeNetRequest` rules to drop connections to known tracking and ad servers before requests leave your browser.
- **Dynamic Domain Blocklist:** Enter custom ad or tracking domains (e.g., `ads.customdomain.com`) and click **Add Rule**. AegisTube dynamically registers them into the browser's active network blocking table without requiring an extension reload.

---

### 6. Config Import & Export
To sync settings across machines or create backups:
- **Export Config:** Click the button in the top-right header of the Options dashboard to download your settings as `aegistube-config.json`.
- **Import Config:** Upload an exported JSON configuration file to instantly restore your custom rules, category toggles, and audio presets.

---

## Developer Guide

### Running Unit Tests
Unit tests cover cryptographic prefix generation, SponsorBlock API handling, and storage state queues:
```bash
npx vitest run
```

### Running E2E Tests
End-to-end tests launch a Chromium instance to verify service worker registration and dashboard rendering:
```bash
npx playwright test
```

### Local Sync Server
To run the optional cross-device synchronization server:
```bash
cd sync-server
npm install
npm run dev
```
The server runs on `http://localhost:8080` with the following endpoints:
- `GET /health` - Health check verification.
- `POST /sync/push` - Store configuration snapshots.
- `GET /sync/pull?client_id=<id>` - Retrieve configuration snapshots.

---

## Troubleshooting & FAQ

**Q: Video player displays a brief black frame before starting.**  
A: This happens when YouTube attempts to insert an unskippable ad slot. AegisTube's ad accelerator immediately mutes the player and speeds through the slot to return you to your video.

**Q: The options page isn't opening.**  
A: Go to `chrome://extensions`, locate AegisTube, click **Details**, scroll down to **Extension options**, or click the gear icon in the toolbar popup.

**Q: Changes to custom rules are not applying.**  
A: Ensure your rule matches standard domain syntax (e.g., `adservice.google.com` rather than a full URL with `http://`). Refresh any open YouTube tabs after saving.
```