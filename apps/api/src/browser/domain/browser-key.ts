import { randomBytes } from 'node:crypto';

const ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const PUBLIC_KEY = /^pk_[A-Za-z0-9]{32}$/;

/**
 * A browser app's public key: `pk_` and 32 base62 characters (~190 bits). Public by
 * design (it ships in the bundle) and allows nothing but posting beacons from the
 * app's allowed origins; it is never accepted by the backend ingest or the API.
 */
export function generatePublicKey(): string {
  let key = '';
  while (key.length < 32) {
    for (const byte of randomBytes(48)) {
      // 248 = 62 * 4: rejection sampling keeps every character equally likely.
      if (byte < 248 && key.length < 32) key += ALPHABET[byte % 62];
    }
  }
  return `pk_${key}`;
}

/** An exact `http(s)://host[:port]` origin, as browsers send it; else null. */
export function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin === value.replace(/\/+$/, '') ? url.origin : null;
  } catch {
    return null;
  }
}
