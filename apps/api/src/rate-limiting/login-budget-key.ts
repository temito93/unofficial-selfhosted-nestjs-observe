import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

/** Stable across IPv6 spellings and IPv4-mapped sockets; the database never stores a raw IP. */
export function loginBudgetKey(client: string): string {
  const address = client.split('%')[0];
  let normalized =
    isIP(address) === 6
      ? new URL(`http://[${address}]/`).hostname.slice(1, -1)
      : address;
  const mapped = /^::ffff:([a-f0-9]{1,4}):([a-f0-9]{1,4})$/.exec(normalized);
  if (mapped) {
    const high = Number.parseInt(mapped[1], 16);
    const low = Number.parseInt(mapped[2], 16);
    normalized = [high >> 8, high & 255, low >> 8, low & 255].join('.');
  }
  return `login:${createHash('sha256').update(normalized).digest('hex')}`;
}
