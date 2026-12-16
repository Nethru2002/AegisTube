import {
  createHash,
  createPrivateKey,
  createPublicKey,
  createSign,
  generateKeyPairSync
} from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

function encodeVarint(value) {
  const bytes = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return Buffer.from(bytes);
}

function encodeLengthDelimitedField(fieldNumber, payload) {
  const tag = encodeVarint((fieldNumber << 3) | 2);
  const len = encodeVarint(payload.length);
  return Buffer.concat([tag, len, payload]);
}

export function deriveChromeExtensionId(spkiDer) {
  const digest = createHash('sha256').update(spkiDer).digest().subarray(0, 16);
  let id = '';
  for (let i = 0; i < digest.length; i += 1) {
    const byte = digest[i];
    id += String.fromCharCode(97 + (byte >> 4));
    id += String.fromCharCode(97 + (byte & 0x0f));
  }
  return id;
}

export async function loadOrCreatePrivateKey(pemPath) {
  try {
    const existingPem = await readFile(pemPath, 'utf8');
    const privateKey = createPrivateKey(existingPem);
    const spkiDer = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
    return { privateKey, spkiDer };
  } catch {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    await mkdir(dirname(pemPath), { recursive: true });
    await writeFile(pemPath, privateKey, { encoding: 'utf8', mode: 0o600 });
    return {
      privateKey: createPrivateKey(privateKey),
      spkiDer: Buffer.from(publicKey)
    };
  }
}

export function buildCrx3Buffer(zipBuffer, privateKey, spkiDer) {
  const crxId = createHash('sha256').update(spkiDer).digest().subarray(0, 16);
  const signedData = encodeLengthDelimitedField(1, crxId);

  const signedDataSizeBuf = Buffer.alloc(4);
  signedDataSizeBuf.writeUInt32LE(signedData.length, 0);

  const contextPrefix = Buffer.from('CRX3 SignedData\x00', 'ascii');
  const signer = createSign('RSA-SHA256');
  signer.update(contextPrefix);
  signer.update(signedDataSizeBuf);
  signer.update(signedData);
  signer.update(zipBuffer);
  const signature = signer.sign(privateKey);

  const proof = Buffer.concat([
    encodeLengthDelimitedField(1, spkiDer),
    encodeLengthDelimitedField(2, signature)
  ]);

  const header = Buffer.concat([
    encodeLengthDelimitedField(2, proof),
    encodeLengthDelimitedField(10000, signedData)
  ]);

  const magic = Buffer.from('Cr24', 'ascii');
  const versionBuf = Buffer.alloc(4);
  versionBuf.writeUInt32LE(3, 0);
  const headerLenBuf = Buffer.alloc(4);
  headerLenBuf.writeUInt32LE(header.length, 0);

  return Buffer.concat([magic, versionBuf, headerLenBuf, header, zipBuffer]);
}