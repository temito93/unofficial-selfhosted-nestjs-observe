import { describe, expect, it } from 'vitest';
import { REDACTED, redactSecrets } from './redact-secrets.js';

describe('redactSecrets', () => {
  it('covers case, header and separator variants at every nesting level', () => {
    const input = {
      headers: {
        AUTHORIZATION: 'secret-a',
        'x-api-key': 'secret-b',
        'Set-Cookie': 'session=secret-c',
      },
      nested: [{ client_secret: 'secret-d', privateKey: 'secret-e' }],
      accessToken: 'secret-f',
    };
    expect(JSON.stringify(redactSecrets(input))).not.toMatch(/secret-[a-f]/);
    expect(input.accessToken).toBe('secret-f');
  });

  it.each([
    'Authorization: Bearer super-secret',
    'Authorization: Basic super-secret',
    'password="super-secret"',
    "'api_key': 'super-secret'",
    'Bearer super-secret',
    'Cookie: session=super-secret; token=also-secret',
    '-----BEGIN PRIVATE KEY-----\nsuper-secret\n-----END PRIVATE KEY-----',
    '-----BEGIN RSA PRIVATE KEY-----\nsuper-secret',
    '{ "authorization": "Bearer super-secret", "nested": {"token":"also-secret"}}',
    'https://user:super-secret@example.com/path?access_token=also-secret&safe=ok',
    '/path?access%5Ftoken=super-secret&safe=ok',
  ])('removes known credentials from free text: %s', (value) => {
    const output = redactSecrets(value);
    expect(output).not.toContain('super-secret');
    expect(output).not.toContain('also-secret');
  });

  it('preserves ordinary telemetry and the formatting of non-secret JSON logs', () => {
    const input = {
      userId: 'user-1',
      email: 'person@example.test',
      text: '{ "count": 2 }',
      traceId: 'trace-1',
      durationMs: 10,
      tags: { operation: 'GET /wallets' },
    };
    expect(redactSecrets(input)).toEqual(input);
  });

  it('supports additional sensitive keys without changing built-in protection', () => {
    expect(
      redactSecrets(
        { email: 'person@example.test', phone: '555', password: 'secret' },
        'email, phone',
      ),
    ).toEqual({ email: REDACTED, phone: REDACTED, password: REDACTED });
  });

  it('does not pollute object prototypes', () => {
    const input = JSON.parse(
      '{"__proto__":{"polluted":true},"password":"secret"}',
    ) as Record<string, unknown>;
    const output = redactSecrets(input);
    expect(Object.getPrototypeOf(output)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(output, '__proto__')).toBe(
      true,
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('is idempotent', () => {
    const input = {
      password: 'secret',
      text: 'https://example.com?token=super-secret',
    };
    const first = redactSecrets(input);
    expect(redactSecrets(first)).toEqual(first);
  });
});

it('preserves ordinary Basic account log messages and long non-secret words', () => {
  expect(redactSecrets('Basic account enabled')).toBe('Basic account enabled');
  const longWord = 'a'.repeat(1_000_000);
  expect(redactSecrets(longWord)).toBe(longWord);
});

it.each([
  'Error: password=super-secret',
  'message="password=super-secret"',
  'Error: Authorization: Basic super-secret',
  'postgresql://user:super-secret@db.example/app',
  'redis://:super-secret@cache.example',
  'mongodb+srv://user:super-secret@cluster.example/app',
  'amqp://user:super-secret@queue.example',
  'Error: password="super-secret',
])('redacts nested assignment and database URI credentials: %s', (value) => {
  expect(redactSecrets(value)).not.toContain('super-secret');
});
