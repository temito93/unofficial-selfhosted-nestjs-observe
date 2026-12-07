import { describe, expect, it } from 'vitest';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from './password.js';

describe('console password hashing', () => {
  it('uses salted scrypt hashes and verifies the complete password', async () => {
    const password = 'correct long passphrase';
    const hash = await hashPassword(password);
    expect(hash).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(hash).not.toContain(password);
    expect(await hashPassword(password)).not.toBe(hash);
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword('wrong long passphrase', hash)).toBe(false);
  });
  it('rejects malformed hashes and never verifies against the dummy hash', async () => {
    expect(await verifyPassword('correct long passphrase', 'bad')).toBe(false);
    expect(
      await verifyPassword('correct long passphrase', DUMMY_PASSWORD_HASH),
    ).toBe(false);
  });
  it('rejects short or excessive new passwords', async () => {
    await expect(hashPassword('short')).rejects.toThrow(/12/);
    await expect(hashPassword('x'.repeat(1025))).rejects.toThrow(/1024/);
  });
});
