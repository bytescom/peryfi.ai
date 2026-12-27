import { createHash, createHmac, pbkdf2Sync } from 'crypto';
import { toHex, utf8 } from '../../src/utils/bytes';
import { decryptString, encryptString } from '../../src/utils/backupCrypto';
import { hmacSha256, pbkdf2Sha256, sha256 } from '../../src/utils/sha256';

describe('sha256', () => {
  it('matches the platform hash, hmac, and pbkdf2', async () => {
    expect(toHex(sha256(utf8('')))).toBe(createHash('sha256').update('').digest('hex'));
    expect(toHex(sha256(utf8('abc')))).toBe(createHash('sha256').update('abc').digest('hex'));
    const key = utf8('key');
    const message = utf8('The quick brown fox jumps over the lazy dog');
    expect(toHex(hmacSha256(key, message))).toBe(createHmac('sha256', key).update(message).digest('hex'));
    const salt = utf8('salt');
    const derived = await pbkdf2Sha256('password', salt, 2, 32);
    expect(toHex(derived)).toBe(pbkdf2Sync('password', salt, 2, 32, 'sha256').toString('hex'));
  });

  it('round-trips a passphrase and rejects the wrong one', async () => {
    const sealed = await encryptString('{"app":"peryfi"}', 'correct horse', 2);
    expect(await decryptString(sealed, 'correct horse')).toBe('{"app":"peryfi"}');
    await expect(decryptString(sealed, 'wrong')).rejects.toThrow('Wrong passphrase');
  });

  it('rejects an absurd iteration count crafted into a sealed backup', async () => {
    const sealed = await encryptString('{"app":"peryfi"}', 'correct horse', 2);
    const malicious = { ...sealed, iterations: 5_000_000_000 };
    await expect(decryptString(malicious, 'correct horse')).rejects.toThrow('invalid iteration count');
  });
});
