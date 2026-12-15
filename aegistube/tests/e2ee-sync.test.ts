import { describe, expect, it } from 'vitest';
import {
  decryptSyncPayload,
  deriveSyncAuthToken,
  encryptSyncPayload
} from '@/shared/e2ee-sync';

describe('Zero-Knowledge E2EE Sync Engine', () => {
  it('encrypts and decrypts payloads using PBKDF2 + AES-256-GCM', async () => {
    const secret = 'correct-horse-battery-staple';
    const payload = JSON.stringify({ ads: 42, whitelist: ['UC123'] });

    const envelope = await encryptSyncPayload(payload, secret);
    expect(envelope.version).toBe(1);
    expect(envelope.ciphertext).not.toContain('UC123');

    const decrypted = await decryptSyncPayload(envelope, secret);
    expect(decrypted).toBe(payload);
  });

  it('rejects decryption with wrong passphrase', async () => {
    const envelope = await encryptSyncPayload('{"secret":true}', 'valid-passphrase-1');
    await expect(decryptSyncPayload(envelope, 'wrong-passphrase-2')).rejects.toThrow(
      'Decryption failed'
    );
  });

  it('enforces minimum passphrase length', async () => {
    await expect(encryptSyncPayload('data', 'short')).rejects.toThrow(
      'at least 8 characters'
    );
  });

  it('derives deterministic auth tokens', async () => {
    const tokenA = await deriveSyncAuthToken('aegis-1', 'my-passphrase');
    const tokenB = await deriveSyncAuthToken('aegis-1', 'my-passphrase');
    const tokenC = await deriveSyncAuthToken('aegis-2', 'my-passphrase');

    expect(tokenA).toHaveLength(64);
    expect(tokenA).toBe(tokenB);
    expect(tokenA).not.toBe(tokenC);
  });
});