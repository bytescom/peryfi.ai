import { installWebCryptoPolyfill } from '../../src/lib/cryptoPolyfill';
import { toHex, utf8 } from '../../src/utils/bytes';
import { createHash } from 'crypto';

describe('WebCrypto subtle.digest & getRandomValues polyfill', () => {
  beforeAll(() => {
    installWebCryptoPolyfill(true);
  });

  it('installs crypto.subtle.digest and crypto.getRandomValues on globalThis', () => {
    expect(typeof (globalThis as any).crypto?.subtle?.digest).toBe('function');
    expect(typeof (globalThis as any).crypto?.getRandomValues).toBe('function');
  });

  it('fills a Uint8Array with random bytes using getRandomValues', () => {
    const array = new Uint8Array(32);
    const result = (globalThis as any).crypto.getRandomValues(array);
    expect(result).toBe(array);
    // At least one non-zero byte out of 32 random bytes
    const hasNonZero = Array.from(array).some((byte) => byte > 0);
    expect(hasNonZero).toBe(true);
  });

  it('computes exact SHA-256 digest matching Node crypto', async () => {
    const input = 'my_pkce_code_verifier_1234567890';
    const encoded = utf8(input);

    const buffer = await (globalThis as any).crypto.subtle.digest('SHA-256', encoded);
    const resultHex = toHex(new Uint8Array(buffer));
    const expectedHex = createHash('sha256').update(input).digest('hex');

    expect(resultHex).toBe(expectedHex);
  });

  it('handles algorithm passed as an object { name: "SHA-256" }', async () => {
    const input = 'test-challenge';
    const encoded = utf8(input);

    const buffer = await (globalThis as any).crypto.subtle.digest({ name: 'SHA-256' }, encoded);
    const resultHex = toHex(new Uint8Array(buffer));
    const expectedHex = createHash('sha256').update(input).digest('hex');

    expect(resultHex).toBe(expectedHex);
  });

  it('rejects unsupported algorithms gracefully', async () => {
    await expect(
      (globalThis as any).crypto.subtle.digest('MD5', utf8('test'))
    ).rejects.toThrow('WebCrypto polyfill only supports SHA-256');
  });
});
