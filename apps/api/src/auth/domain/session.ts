import { createHash, randomBytes } from 'node:crypto';
export const SESSION_COOKIE = 'observe_session';
export const MIN_SESSION_DAYS = 1;
export const MAX_SESSION_DAYS = 365;
export const DEFAULT_SESSION_DAYS = 30;
export const sessionMaxAgeSeconds = (days: number): number => days * 86_400;
export const newSessionToken = (): string =>
  randomBytes(32).toString('base64url');
export function hashSessionToken(token: string | undefined): string | null {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash('sha256').update(token).digest('hex');
}
