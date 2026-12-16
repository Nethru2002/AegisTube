import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const rootDir = process.cwd();
const artifactsDir = resolve(rootDir, 'build-artifacts');
const releaseDir = resolve(rootDir, 'release');
const signedTempDir = resolve(releaseDir, 'signed-firefox-tmp');

async function findSingleXpi(dir) {
  const entries = await readdir(dir);
  const xpi = entries.find((name) => name.endsWith('.xpi'));
  return xpi ? resolve(dir, xpi) : null;
}

async function signTarget(sourceSubDir, targetFileName, apiKey, apiSecret) {
  await rm(signedTempDir, { recursive: true, force: true });
  await mkdir(signedTempDir, { recursive: true });

  const result = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    [
      '--yes',
      'web-ext',
      'sign',
      '--channel=unlisted',
      `--source-dir=${resolve(artifactsDir, sourceSubDir)}`,
      `--artifacts-dir=${signedTempDir}`,
      `--api-key=${apiKey}`,
      `--api-secret=${apiSecret}`
    ],
    { stdio: 'inherit' }
  );

  if (result.status !== 0) {
    throw new Error(`web-ext sign failed for ${sourceSubDir}`);
  }

  const signedXpiPath = await findSingleXpi(signedTempDir);
  if (!signedXpiPath) {
    throw new Error(`No signed .xpi produced for ${sourceSubDir}`);
  }

  const destPath = resolve(releaseDir, targetFileName);
  await copyFile(signedXpiPath, destPath);
  const bytes = await readFile(destPath);
  return createHash('sha256').update(bytes).digest('hex');
}

async function main() {
  const apiKey = process.env.AMO_JWT_ISSUER || '';
  const apiSecret = process.env.AMO_JWT_SECRET || '';

  if (!apiKey || !apiSecret) {
    console.log(
      'Skipping AMO signing: set AMO_JWT_ISSUER and AMO_JWT_SECRET to sign .xpi bundles.'
    );
    return;
  }

  const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'));
  const version = pkg.version || '1.0.0';

  const mv3Name = `aegistube-firefox-mv3-v${version}.xpi`;
  const mv2Name = `aegistube-firefox-mv2-v${version}.xpi`;

  const mv3Hash = await signTarget('firefox-mv3', mv3Name, apiKey, apiSecret);
  const mv2Hash = await signTarget('firefox-mv2', mv2Name, apiKey, apiSecret);

  await rm(signedTempDir, { recursive: true, force: true });

  const updatesPath = resolve(releaseDir, 'updates.json');
  const updates = JSON.parse(await readFile(updatesPath, 'utf8'));
  updates.addons['aegistube@aegistube.dev'].updates[0].update_hash = `sha256:${mv3Hash}`;
  updates.addons['aegistube-mv2@aegistube.dev'].updates[0].update_hash = `sha256:${mv2Hash}`;
  await writeFile(updatesPath, `${JSON.stringify(updates, null, 2)}\n`, 'utf8');

  const checksumPath = resolve(releaseDir, 'checksums.sha256.txt');
  const existingLines = (await readFile(checksumPath, 'utf8'))
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      if (line.endsWith(`  ${mv3Name}`)) return `${mv3Hash}  ${mv3Name}`;
      if (line.endsWith(`  ${mv2Name}`)) return `${mv2Hash}  ${mv2Name}`;
      return line;
    });
  await writeFile(checksumPath, `${existingLines.join('\n')}\n`, 'utf8');

  console.log('Signed Firefox MV3 and MV2 .xpi packages via Mozilla AMO.');
}

void main();