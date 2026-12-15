import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const distDir = resolve(rootDir, 'dist');
const artifactsDir = resolve(rootDir, 'build-artifacts');
const chromeMv3Dir = resolve(artifactsDir, 'chrome-mv3');
const firefoxMv3Dir = resolve(artifactsDir, 'firefox-mv3');
const firefoxMv2Dir = resolve(artifactsDir, 'firefox-mv2');
const safariDir = resolve(artifactsDir, 'safari-web-extension');

async function buildTargets() {
  await rm(artifactsDir, { recursive: true, force: true });
  await Promise.all([
    mkdir(chromeMv3Dir, { recursive: true }),
    mkdir(firefoxMv3Dir, { recursive: true }),
    mkdir(firefoxMv2Dir, { recursive: true }),
    mkdir(safariDir, { recursive: true })
  ]);

  await Promise.all([
    cp(distDir, chromeMv3Dir, { recursive: true }),
    cp(distDir, firefoxMv3Dir, { recursive: true }),
    cp(distDir, firefoxMv2Dir, { recursive: true }),
    cp(distDir, safariDir, { recursive: true })
  ]);

  const manifestRaw = await readFile(resolve(distDir, 'manifest.json'), 'utf8');
  const baseManifest = JSON.parse(manifestRaw);

  const firefoxMv3 = structuredClone(baseManifest);
  firefoxMv3.background = {
    scripts: ['background.js'],
    type: 'module'
  };
  firefoxMv3.browser_specific_settings = {
    gecko: {
      id: 'aegistube@aegistube.dev',
      strict_min_version: '128.0'
    }
  };

  const firefoxMv2 = {
    manifest_version: 2,
    name: baseManifest.name,
    version: baseManifest.version,
    description: baseManifest.description,
    default_locale: baseManifest.default_locale,
    permissions: [
      'storage',
      'alarms',
      'tabs',
      'webRequest',
      'webRequestBlocking',
      '*://*.youtube.com/*',
      '*://*.youtube-nocookie.com/*',
      '*://*.googlevideo.com/*',
      '*://doubleclick.net/*',
      '*://*.googlesyndication.com/*',
      '*://sponsor.ajay.app/*'
    ],
    background: {
      scripts: ['background.js'],
      persistent: false
    },
    browser_action: {
      default_popup: baseManifest.action.default_popup,
      default_title: baseManifest.action.default_title
    },
    options_ui: {
      page: baseManifest.options_page,
      open_in_tab: true
    },
    content_scripts: [
      {
        matches: ['*://*.youtube.com/*'],
        js: ['content.js'],
        css: ['content.css'],
        run_at: 'document_idle'
      }
    ],
    browser_specific_settings: {
      gecko: {
        id: 'aegistube-mv2@aegistube.dev',
        strict_min_version: '115.0'
      }
    }
  };

  const safariManifest = structuredClone(baseManifest);
  if (Array.isArray(safariManifest.content_scripts)) {
    safariManifest.content_scripts = safariManifest.content_scripts.map((cs) => {
      const { world: _omitWorld, ...rest } = cs;
      return rest;
    });
  }

  await Promise.all([
    writeFile(
      resolve(firefoxMv3Dir, 'manifest.json'),
      JSON.stringify(firefoxMv3, null, 2),
      'utf8'
    ),
    writeFile(
      resolve(firefoxMv2Dir, 'manifest.json'),
      JSON.stringify(firefoxMv2, null, 2),
      'utf8'
    ),
    writeFile(
      resolve(safariDir, 'manifest.json'),
      JSON.stringify(safariManifest, null, 2),
      'utf8'
    )
  ]);

  console.log(
    'Packaged 4 targets: chrome-mv3, firefox-mv3, firefox-mv2, and safari-web-extension'
  );
}

void buildTargets();