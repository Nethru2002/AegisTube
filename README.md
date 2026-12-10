# AegisTube

AegisTube is a high-precision, production-grade YouTube ad-blocking, SponsorBlock k-anonymity skipping, and audio normalization suite built as a Manifest V3 browser extension with an enterprise-scale toolchain.

---

## Architecture & Core Systems

1. **Manifest V3 Network Guard:** Leverages Chrome's `declarativeNetRequest` API and dynamic custom domain compilation to intercept and block tracking telemetry, DoubleClick ads, and midroll endpoints before they load.
2. **Main-World Injection Bridge:** Executes a lightweight bridge script inside YouTube's V8 page execution context to neutralize runtime anti-adblock detection and player throttling traps.
3. **k-Anonymity SponsorBlock Integration:** Queries the SponsorBlock API securely using SHA-256 4-character prefix hashing, keeping user watch history private.
4. **IndexedDB Local Persistence:** Replaces volatile in-memory caching with asynchronous IndexedDB storage to persist thousands of video sponsor segment hashes across browser reboots without storage constraints.
5. **Web Audio DSP Normalizer:** Dynamically compresses sudden audio volume spikes and boosts quiet dialogue in real-time using native Web Audio API nodes.
6. **Isolated Shadow DOM HUD:** Renders non-intrusive notification toasts with Undo triggers and color-coded timeline markers directly on YouTube's seek bar without style pollution.
7. **Enterprise Studio Control Center:** Built with React 19, Tailwind CSS v4, and Zustand 5 for deep granular control over telemetry, blocklists, and audio parameters.
8. **Polyglot Sync Microservice:** Includes a high-performance backend synchronization server implemented in both Rust (Axum) and Node.js (Fastify) for cross-profile configuration sync.

---

## Project Structure

```text
aegistube/
├── .github/
│   └── workflows/
│       └── ci.yml
├── public/
│   ├── manifest.json
│   ├── content.css
│   └── rules/
│       └── network-rules.json
├── src/
│   ├── background/
│   │   ├── ruleset-manager.ts
│   │   ├── service-worker.ts
│   │   ├── sponsorblock-client.ts
│   │   └── telemetry-engine.ts
│   ├── content/
│   │   ├── ad-guard-engine.ts
│   │   ├── audio-enhancer.ts
│   │   ├── index.ts
│   │   ├── main-world-bridge.ts
│   │   ├── shadow-hud.ts
│   │   └── sponsor-skip-engine.ts
│   ├── shared/
│   │   ├── constants.ts
│   │   ├── crypto.ts
│   │   ├── idb-cache.ts
│   │   ├── storage.ts
│   │   ├── types.ts
│   │   └── youtube.ts
│   └── ui/
│       ├── components/
│       │   ├── StatCard.tsx
│       │   └── ToggleSwitch.tsx
│       ├── options/
│       │   ├── OptionsApp.tsx
│       │   └── main.tsx
│       ├── popup/
│       │   ├── PopupApp.tsx
│       │   └── main.tsx
│       ├── store/
│       │   └── useAppStore.ts
│       └── styles/
│       │   └── index.css
│       └── global.d.ts
├── sync-server/
│   └── src/
│       └── main.ts
├── tests/
│   ├── crypto.test.ts
│   ├── sponsorblock-client.test.ts
│   ├── telemetry-engine.test.ts
│   └── e2e/
│       └── extension-lifecycle.spec.ts
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vite.content.config.ts
├── vitest.config.ts
├── playwright.config.ts
└── README.md
```

---

## Setup & Installation

### Prerequisites
* **Node.js** (v20+ recommended)
* **npm**

### 1. Install Dependencies
Open your terminal inside the `aegistube` root folder and run:
```bash
npm install
```

### 2. Build the Extension
Compile all TypeScript files, bundles, and assets into the production output folder (`dist/`):
```bash
npm run build
```

### 3. Load into Your Browser
1. Open Google Chrome, Brave, or Microsoft Edge.
2. Navigate to `chrome://extensions`.
3. Enable **Developer mode** using the toggle switch in the top-right corner.
4. Click **Load unpacked** (top-left).
5. Select the generated **`dist/`** directory inside your `aegistube` folder.

---

## Testing & Quality Assurance

### Run Unit Tests (Vitest)
Executes isolated tests for cryptographic hashing, SponsorBlock response handling, and asynchronous telemetry queues:
```bash
npx vitest run
```

### Run End-to-End Tests (Playwright)
Launches automated browser instances to verify service worker registration and enterprise studio dashboard rendering:
```bash
npx playwright test
```

---

## Running the Backend Sync Server (Optional)

To run the optional Fastify profile synchronization microservice locally:
```bash
cd sync-server
npm install
npm run dev
```
The server will run on port `8080`, providing REST endpoints (`/health`, `/sync/push`, `/sync/pull`) for cross-profile configuration sharing.
```