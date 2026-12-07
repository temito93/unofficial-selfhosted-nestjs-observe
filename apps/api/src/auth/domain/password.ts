import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const FORMAT = 'scrypt$32768$8$1';
const SALT_BYTES = 16;
const KEY_BYTES = 64;
/** Same KDF cost for an unknown account; no valid password is configured for this placeholder. */
export const DUMMY_PASSWORD_HASH = `${FORMAT}$${Buffer.alloc(SALT_BYTES).toString('base64url')}$${Buffer.alloc(KEY_BYTES).toString('base64url')}`;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      KEY_BYTES,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}
export async function hashPassword(password: string): Promise<string> {
  const length = Array.from(password).length;
  if (length < 12 || length > 1024)
    throw new RangeError('Passwords must contain 12 to 1024 characters');
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt);
  return `${FORMAT}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
export async function verifyPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  const parts = encoded.split('$');
  if (
    parts.length !== 6 ||
    parts.slice(0, 4).join('$') !== FORMAT ||
    password.length > 4096
  )
    return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (
    salt.length !== SALT_BYTES ||
    expected.length !== KEY_BYTES ||
    salt.toString('base64url') !== parts[4] ||
    expected.toString('base64url') !== parts[5]
  )
    return false;
  return timingSafeEqual(await derive(password, salt), expected);
}
