import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const distDir = resolve(rootDir, 'dist');
const artifactsDir = resolve(rootDir, 'build-artifacts');
const chromeDir = resolve(artifactsDir, 'chrome-mv3');
const firefoxDir = resolve(artifactsDir, 'firefox-mv3');

async function buildTargets() {
  await rm(artifactsDir, { recursive: true, force: true });
  await mkdir(chromeDir, { recursive: true });
  await mkdir(firefoxDir, { recursive: true });

  await cp(distDir, chromeDir, { recursive: true });
  await cp(distDir, firefoxDir, { recursive: true });

  const manifestRaw = await readFile(resolve(distDir, 'manifest.json'), 'utf8');
  const firefoxManifest = JSON.parse(manifestRaw);

  firefoxManifest.background = {
    scripts: ['background.js'],
    type: 'module'
  };

  firefoxManifest.browser_specific_settings = {
    gecko: {
      id: 'aegistube@aegistube.dev',
      strict_min_version: '128.0'
    }
  };

  await writeFile(
    resolve(firefoxDir, 'manifest.json'),
    JSON.stringify(firefoxManifest, null, 2),
    'utf8'
  );

  console.log('Packaged targets created in build-artifacts/chrome-mv3 and build-artifacts/firefox-mv3');
}

void buildTargets();