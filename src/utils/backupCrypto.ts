import { concat, fromHex, randomBytes, timingSafeEqual, toHex, u32be, utf8 } from './bytes';
import { hmacSha256, pbkdf2Sha256 } from './sha256';

/**
 * OWASP-recommended PBKDF2-HMAC-SHA256 work factor. The value travels inside each
 * sealed backup, so older 10k-iteration backups keep decrypting unchanged.
 */
export const BACKUP_KDF_ITERATIONS = 600000;

/** Upper bound when decrypting: a crafted backup must not be able to demand unbounded CPU. */
const MAX_BACKUP_KDF_ITERATIONS = 2000000;

export interface SealedBackup {
  app: 'peryfi' | 'fiscally';
  version: 1;
  encrypted: true;
  kdf: 'pbkdf2-sha256';
  iterations: number;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

function keystream(key: Uint8Array, iv: Uint8Array, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let offset = 0;
  let counter = 0;
  while (offset < length) {
    const block = hmacSha256(key, concat(iv, u32be(counter)));
    const take = Math.min(block.length, length - offset);
    out.set(block.subarray(0, take), offset);
    offset += take;
    counter += 1;
  }
  return out;
}

export async function encryptString(plaintext: string, passphrase: string, iterations = BACKUP_KDF_ITERATIONS): Promise<SealedBackup> {
  if (!passphrase) throw new Error('Enter a passphrase');
  const salt = randomBytes(16);
  const iv = randomBytes(16);
  const material = await pbkdf2Sha256(passphrase, salt, iterations, 32);
  const macKey = hmacSha256(material, utf8('peryfi-mac'));
  const encKey = hmacSha256(material, utf8('peryfi-enc'));
  const plain = utf8(plaintext);
  const stream = keystream(encKey, iv, plain.length);
  const ciphertext = new Uint8Array(plain.length);
  for (let index = 0; index < plain.length; index += 1) ciphertext[index] = plain[index] ^ stream[index];
  const tag = hmacSha256(macKey, concat(iv, ciphertext));
  return {
    app: 'peryfi',
    version: 1,
    encrypted: true,
    kdf: 'pbkdf2-sha256',
    iterations,
    salt: toHex(salt),
    iv: toHex(iv),
    tag: toHex(tag),
    ciphertext: toHex(ciphertext),
  };
}

export async function decryptString(sealed: SealedBackup, passphrase: string): Promise<string> {
  if (!passphrase) throw new Error('This backup needs a passphrase');
  if (!Number.isInteger(sealed.iterations) || sealed.iterations < 1 || sealed.iterations > MAX_BACKUP_KDF_ITERATIONS) {
    throw new Error('This backup file is corrupted (invalid iteration count)');
  }
  const salt = fromHex(sealed.salt);
  const iv = fromHex(sealed.iv);
  const ciphertext = fromHex(sealed.ciphertext);
  const material = await pbkdf2Sha256(passphrase, salt, sealed.iterations, 32);
  const isLegacy = sealed.app === 'fiscally';
  const macKey = hmacSha256(material, utf8(isLegacy ? 'fiscally-mac' : 'peryfi-mac'));
  const encKey = hmacSha256(material, utf8(isLegacy ? 'fiscally-enc' : 'peryfi-enc'));
  const tag = hmacSha256(macKey, concat(iv, ciphertext));
  if (!timingSafeEqual(tag, fromHex(sealed.tag))) throw new Error('Wrong passphrase');
  const stream = keystream(encKey, iv, ciphertext.length);
  const plain = new Uint8Array(ciphertext.length);
  for (let index = 0; index < ciphertext.length; index += 1) plain[index] = ciphertext[index] ^ stream[index];
  return new TextDecoder().decode(plain);
}
