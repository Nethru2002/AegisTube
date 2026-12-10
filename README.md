# AegisTube

A lightweight, high-performance browser extension to block YouTube ads, skip sponsored segments using SponsorBlock, normalize audio, and remove distractions.

---

## Features

- **Ad Blocking:** Neutralizes banner ads, overlays, and video ad streams using Manifest V3 declarative rules and DOM mutation observers.
- **Sponsor Skipping:** Automatically skips in-video sponsor segments, intros, and self-promotions using the community-driven SponsorBlock API with k-anonymity privacy.
- **Audio Normalization:** Smooths out sudden volume spikes using a Web Audio API dynamics compressor.
- **Distraction-Free UI:** Clean options panel to hide YouTube Shorts, comment sections, and sidebar recommendations.
- **Activity Telemetry:** Tracks stats on how many ads and sponsors you've skipped and how much time you've saved.

---

## Project Structure

```text
aegistube/
├── public/               # Extension manifest, styles, and network rules
├── src/                  # Extension source code
│   ├── background/       # Background service worker and rules manager
│   ├── content/          # Page script injected into YouTube
│   ├── shared/           # Types, storage handlers, and utilities
│   └── ui/               # React popup and options settings dashboard
├── sync-server/          # Optional local profile sync backend
├── tests/                # Unit and E2E test suites
└── package.json
```

---

## Getting Started

### Prerequisites
- Node.js (v20+)
- npm

### 1. Install & Build
Open a terminal in the project directory and run:
```bash
npm install
npm run build
```
This compiles the extension into a `dist/` folder.

### 2. Load into Chrome / Edge / Brave
1. Open your browser and go to `chrome://extensions`.
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** in the top-left corner.
4. Select the generated **`dist/`** folder.

---

## Running Tests

- **Run unit tests:**
  ```bash
  npx vitest run
  ```
- **Run E2E browser tests:**
  ```bash
  npx playwright test
  ```