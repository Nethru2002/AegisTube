import { describe, expect, it } from 'vitest';
import { sha256Hex } from '@/shared/crypto';

describe('Crypto Engine', () => {
  it('generates correct sha256 hex string for video id', async () => {
    const hash = await sha256Hex('dQw4w9WgXcQ');
    expect(hash).toBe('5f6b0b4e201f2a7e66927abb5cadeec81624dcc8efe6644b78aa182213f653a2');
  });

  it('handles empty string hashing without crashing', async () => {
    const hash = await sha256Hex('');
    expect(hash).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});