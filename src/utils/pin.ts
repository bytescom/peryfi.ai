import { fromHex, toHex, utf8 } from './bytes';
import { sha256 } from './sha256';

export const PIN_ITERATIONS = 10000;

export function hashPin(pin: string, salt: Uint8Array, iterations = PIN_ITERATIONS): string {
  let block = sha256(concatPin(salt, pin));
  for (let round = 1; round < iterations; round += 1) block = sha256(block);
  return toHex(block);
}

function concatPin(salt: Uint8Array, pin: string): Uint8Array {
  const pinBytes = utf8(pin);
  const out = new Uint8Array(salt.length + pinBytes.length);
  out.set(salt);
  out.set(pinBytes, salt.length);
  return out;
}

export function pinMatches(pin: string, saltHex: string, hash: string, iterations = PIN_ITERATIONS): boolean {
  return hashPin(pin, fromHex(saltHex), iterations) === hash;
}

/** Delay after consecutive wrong PINs. The first two misses are immediate. */
export function lockDelayMs(failures: number): number {
  if (failures < 3) return 0;
  if (failures === 3) return 15_000;
  if (failures === 4) return 30_000;
  return 60_000;
}

export function isPinShape(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}
