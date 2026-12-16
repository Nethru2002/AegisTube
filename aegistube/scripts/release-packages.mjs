import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import {
  buildCrx3Buffer,
  deriveChromeExtensionId,
  loadOrCreatePrivateKey
} from './crx3-builder.mjs';

const rootDir = process.cwd();
const artifactsDir = resolve(rootDir, 'build-artifacts');
const releaseDir = resolve(rootDir, 'release');
const keyFilePath = resolve(rootDir, 'keys', 'chrome-mv3.pem');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function collectFiles(dir, baseDir = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath, baseDir)));
    } else if (entry.isFile()) {
      files.push({
        fullPath,
        relPath: relative(baseDir, fullPath).replace(/\\/g, '/')
      });
    }
  }
  return files;
}

async function createZipBuffer(sourceDir) {
  const files = await collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const rawData = await readFile(file.fullPath);
    const compressed = deflateRawSync(rawData, { level: 9 });
    const nameBuf = Buffer.from(file.relPath, 'utf8');
    const crc = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, compressed);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirectory, eocd]);
}

async function loadReleaseConfig() {
  const defaults = {
    releaseBaseUrl: 'https://github.com/your-org/AegisTube/releases/latest/download',
    chromeAppId: ''
  };
  try {
    const raw = await readFile(resolve(rootDir, 'release.config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    const configuredId =
      process.env.AEGISTUBE_CHROME_APP_ID || parsed.chromeAppId || '';
    return {
      releaseBaseUrl: String(
        process.env.AEGISTUBE_RELEASE_BASE_URL || parsed.releaseBaseUrl || defaults.releaseBaseUrl
      ).replace(/\/+$/, ''),
      chromeAppId:
        configuredId === 'replace-with-your-chrome-extension-id' ? '' : configuredId
    };
  } catch {
    return {
      releaseBaseUrl: (process.env.AEGISTUBE_RELEASE_BASE_URL || defaults.releaseBaseUrl).replace(/\/+$/, ''),
      chromeAppId: process.env.AEGISTUBE_CHROME_APP_ID || ''
    };
  }
}

async function runReleasePackaging() {
  const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'));
  const config = await loadReleaseConfig();
  const version = pkg.version || '1.0.0';

  await rm(releaseDir, { recursive: true, force: true });
  await mkdir(releaseDir, { recursive: true });

  const targets = [
    { dir: 'chrome-mv3', file: `aegistube-chrome-mv3-v${version}.zip` },
    { dir: 'firefox-mv3', file: `aegistube-firefox-mv3-v${version}.xpi` },
    { dir: 'firefox-mv2', file: `aegistube-firefox-mv2-v${version}.xpi` },
    { dir: 'safari-web-extension', file: `aegistube-safari-web-extension-v${version}.zip` }
  ];

  const checksumLines = [];
  const hashes = {};
  let chromeZipBuffer = null;

  for (const target of targets) {
    const buffer = await createZipBuffer(resolve(artifactsDir, target.dir));
    if (target.dir === 'chrome-mv3') {
      chromeZipBuffer = buffer;
    }
    await writeFile(resolve(releaseDir, target.file), buffer);
    const hash = createHash('sha256').update(buffer).digest('hex');
    hashes[target.dir] = { file: target.file, sha256: hash };
    checksumLines.push(`${hash}  ${target.file}`);
  }

  const { privateKey, spkiDer } = await loadOrCreatePrivateKey(keyFilePath);
  const derivedAppId = deriveChromeExtensionId(spkiDer);
  const effectiveAppId = config.chromeAppId || derivedAppId;
  const crxFile = `aegistube-chrome-mv3-v${version}.crx`;
  const crxBuffer = buildCrx3Buffer(chromeZipBuffer, privateKey, spkiDer);
  await writeFile(resolve(releaseDir, crxFile), crxBuffer);
  const crxHash = createHash('sha256').update(crxBuffer).digest('hex');
  checksumLines.push(`${crxHash}  ${crxFile}`);

  await writeFile(resolve(releaseDir, 'checksums.sha256.txt'), `${checksumLines.join('\n')}\n`, 'utf8');

  const chromeUpdatesXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">',
    `  <app appid="${effectiveAppId}">`,
    `    <updatecheck codebase="${config.releaseBaseUrl}/${crxFile}" version="${version}" />`,
    '  </app>',
    '</gupdate>'
  ].join('\n');

  const firefoxUpdatesJson = {
    addons: {
      'aegistube@aegistube.dev': {
        updates: [
          {
            version,
            update_link: `${config.releaseBaseUrl}/${hashes['firefox-mv3'].file}`,
            update_hash: `sha256:${hashes['firefox-mv3'].sha256}`
          }
        ]
      },
      'aegistube-mv2@aegistube.dev': {
        updates: [
          {
            version,
            update_link: `${config.releaseBaseUrl}/${hashes['firefox-mv2'].file}`,
            update_hash: `sha256:${hashes['firefox-mv2'].sha256}`
          }
        ]
      }
    }
  };

  await writeFile(resolve(releaseDir, 'updates.xml'), `${chromeUpdatesXml}\n`, 'utf8');
  await writeFile(
    resolve(releaseDir, 'updates.json'),
    `${JSON.stringify(firefoxUpdatesJson, null, 2)}\n`,
    'utf8'
  );

  console.log(`Generated CRX3 (${crxFile}, appid=${effectiveAppId}), ZIP, XPI, checksums, updates.xml, and updates.json`);
}

void runReleasePackaging();