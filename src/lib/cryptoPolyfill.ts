import * as ExpoCrypto from 'expo-crypto';
import { sha256 } from '../utils/sha256';

/**
 * Polyfill for `crypto.getRandomValues` and `crypto.subtle.digest` in React Native Hermes.
 *
 * `@supabase/supabase-js` (via `@supabase/auth-js`) uses:
 * 1. `crypto.getRandomValues(bytes)` to generate the PKCE code verifier.
 * 2. `crypto.subtle.digest('SHA-256', ...)` to generate PKCE SHA-256 code challenges (`code_challenge_method: 'S256'`).
 *
 * Without `getRandomValues`, Hermes throws `TypeError: undefined is not a function` on `signInWithOAuth`.
 * This polyfill provides standard WebCrypto methods on `globalThis.crypto`.
 */
export function installWebCryptoPolyfill(force = false): void {
  if (typeof globalThis === 'undefined') return;

  if (typeof (globalThis as any).crypto === 'undefined') {
    (globalThis as any).crypto = {};
  }

  const cryptoObj = (globalThis as any).crypto;

  if (force || typeof cryptoObj.getRandomValues !== 'function') {
    cryptoObj.getRandomValues = <T extends ArrayBufferView | null>(array: T): T => {
      if (!array) return array;

      // 1. In Node / Jest environment, prefer native Node crypto directly
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const nodeCrypto = require('crypto');
        if (nodeCrypto && typeof nodeCrypto.randomFillSync === 'function') {
          nodeCrypto.randomFillSync(array);
          return array;
        }
      } catch {}

      // 2. In React Native / Expo environment, use ExpoCrypto
      try {
        if (typeof ExpoCrypto.getRandomValues === 'function') {
          const res = ExpoCrypto.getRandomValues(array as any);
          if (res) return res as T;
        }
      } catch {}

      try {
        if (typeof ExpoCrypto.getRandomBytes === 'function') {
          const bytes = ExpoCrypto.getRandomBytes(array.byteLength);
          new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes);
          return array;
        }
      } catch {}

      throw new Error('crypto.getRandomValues is not supported in this environment');
    };
  }

  if (!cryptoObj.subtle) {
    cryptoObj.subtle = {};
  }

  if (force || typeof cryptoObj.subtle.digest !== 'function') {
    cryptoObj.subtle.digest = async (
      algorithm: string | { name: string },
      data: BufferSource
    ): Promise<ArrayBuffer> => {
      const algoName = typeof algorithm === 'string' ? algorithm : algorithm?.name;
      const normalized = String(algoName || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

      if (normalized !== 'SHA256') {
        throw new Error(`WebCrypto polyfill only supports SHA-256, received: ${String(algoName)}`);
      }

      let bytes: Uint8Array;
      if (data instanceof ArrayBuffer) {
        bytes = new Uint8Array(data);
      } else if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      } else {
        throw new TypeError('Expected BufferSource (ArrayBuffer or TypedArray)');
      }

      const hashed = sha256(bytes);
      const out = new Uint8Array(hashed.byteLength);
      out.set(hashed);
      return out.buffer as ArrayBuffer;
    };
  }
}

// Auto-install on module import
installWebCryptoPolyfill();
