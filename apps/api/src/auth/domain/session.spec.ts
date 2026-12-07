import { expect, it } from 'vitest';
import {
  hashSessionToken,
  newSessionToken,
  sessionMaxAgeSeconds,
} from './session.js';
it('creates random opaque tokens and stores only a hash', () => {
  const token = newSessionToken();
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(newSessionToken()).not.toBe(token);
  expect(hashSessionToken(token)).toMatch(/^[a-f0-9]{64}$/);
  expect(hashSessionToken(token)).not.toContain(token);
  expect(hashSessionToken(undefined)).toBeNull();
  expect(hashSessionToken('legacy.signature')).toBeNull();
  expect(sessionMaxAgeSeconds(30)).toBe(2592000);
});
