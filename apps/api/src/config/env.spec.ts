import { describe, expect, it } from 'vitest';
import { databaseOptions, validateEnv } from './env.js';

describe('validateEnv', () => {
  it('fills in the documented defaults', () => {
    expect(validateEnv({})).toEqual({
      APP_TIMEZONE: 'UTC',
      COUNTRY: '',
      MAILER_SMTP_HOST: '',
      MAILER_SMTP_PORT: '587',
      MAILER_SMTP_USERNAME: '',
      MAILER_SMTP_PASSWORD: '',
      MAILER_FROM: '',
      OBSERVE_DASHBOARD_URL: '',
      WEEKLY_EMAIL_WORKER_ENABLED: true,
      API_PORT: 3000,
      TRUST_PROXY: '',
      CORS_ORIGINS: 'http://localhost:5173',
      DATABASE_HOST: 'localhost',
      DATABASE_PORT: 5432,
      DATABASE_USER: 'observe',
      DATABASE_PASSWORD: 'observe',
      DATABASE_NAME: 'observe',
      DATABASE_SCHEMA: 'observe',
      DATABASE_POOL_MAX: 10,
      DATABASE_MIGRATE_ON_START: true,
      RETENTION_DAYS: 14,
      INGEST_REQUESTS_PER_MINUTE: 120,
      BROWSER_REQUESTS_PER_MINUTE: 600,
      BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE: 30,
      TELEMETRY_REDACT_KEYS: '',
      AGGREGATE_RETENTION_DAYS: 90,
    });
  });

  it('does not trust forwarding headers unless proxies are explicitly configured', () => {
    expect(validateEnv({}).TRUST_PROXY).toBe('');
  });

  it.each([
    'true',
    '1',
    'loopback',
    '0.0.0.0/0',
    '::/0',
    '192.0.2.1/33',
    '::1/129',
    '127.0.0.1,,::1',
  ])('rejects unsafe or invalid TRUST_PROXY=%j', (value) => {
    expect(() => validateEnv({ TRUST_PROXY: value })).toThrow(/TRUST_PROXY/);
  });

  it('accepts explicit proxy IPs and CIDRs', () => {
    expect(
      validateEnv({ TRUST_PROXY: '127.0.0.1,10.20.0.0/24,::1' }).TRUST_PROXY,
    ).toBe('127.0.0.1,10.20.0.0/24,::1');
  });

  it.each([
    '*',
    'null',
    'https://example.com/path',
    'https://user:pass@example.com',
    'ftp://example.com',
    'https://example.com,',
  ])('rejects invalid CORS_ORIGINS=%j', (value) => {
    expect(() => validateEnv({ CORS_ORIGINS: value })).toThrow(/CORS_ORIGINS/);
  });

  it('allows exact dashboard origins or no cross-origin access', () => {
    expect(validateEnv({}).CORS_ORIGINS).toBe('http://localhost:5173');
    expect(validateEnv({ CORS_ORIGINS: '' }).CORS_ORIGINS).toBe('');
    expect(
      validateEnv({
        CORS_ORIGINS: 'https://observe.example.com,http://localhost:5173',
      }).CORS_ORIGINS,
    ).toBe('https://observe.example.com,http://localhost:5173');
  });

  it('converts numbers from strings', () => {
    const env = validateEnv({ API_PORT: '8080', RETENTION_DAYS: '30' });
    expect(env.API_PORT).toBe(8080);
    expect(env.RETENTION_DAYS).toBe(30);
  });

  it.each([
    ['false', false],
    ['0', false],
    ['no', false],
    ['off', false],
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    ['on', true],
    ['', true],
  ])('reads DATABASE_MIGRATE_ON_START=%j as %s', (value, expected) => {
    expect(
      validateEnv({ DATABASE_MIGRATE_ON_START: value })
        .DATABASE_MIGRATE_ON_START,
    ).toBe(expected);
  });

  it.each([
    ['a zero ingest budget', { INGEST_REQUESTS_PER_MINUTE: '0' }],
    ['an excessive ingest budget', { INGEST_REQUESTS_PER_MINUTE: '10001' }],
    ['a zero browser budget', { BROWSER_REQUESTS_PER_MINUTE: '0' }],
    [
      'a zero browser client budget',
      { BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE: '0' },
    ],
    ['a non-numeric port', { API_PORT: 'abc' }],
    ['a port out of range', { DATABASE_PORT: '70000' }],
    ['a zero retention', { RETENTION_DAYS: '0' }],
    ['a fractional pool size', { DATABASE_POOL_MAX: '2.5' }],
    ['an empty host', { DATABASE_HOST: '' }],
    ['an empty dashboard dir', { DASHBOARD_DIR: '' }],
  ])('rejects %s', (_, config) => {
    expect(() => validateEnv(config)).toThrow(/^Invalid environment: /);
  });

  it('keeps optional settings when set', () => {
    const env = validateEnv({
      DASHBOARD_DIR: '/app/web',
      OBSERVE_ENDPOINT: 'http://localhost:3000',
    });
    expect(env.DASHBOARD_DIR).toBe('/app/web');
    expect(env.OBSERVE_ENDPOINT).toBe('http://localhost:3000');
  });
});

describe('databaseOptions', () => {
  it('maps the env to connection settings', () => {
    const env = validateEnv({ DATABASE_HOST: 'db', DATABASE_POOL_MAX: '5' });
    expect(databaseOptions((key) => env[key])).toEqual({
      host: 'db',
      port: 5432,
      user: 'observe',
      password: 'observe',
      database: 'observe',
      poolMax: 5,
      schema: 'observe',
    });
  });
});

describe('weekly report deployment configuration', () => {
  it('accepts a dynamic timezone and country, and rejects invalid IANA names', () => {
    const env = validateEnv({ APP_TIMEZONE: 'Europe/Berlin', COUNTRY: 'DE' });
    expect(env.APP_TIMEZONE).toBe('Europe/Berlin');
    expect(env.COUNTRY).toBe('DE');
    expect(() => validateEnv({ APP_TIMEZONE: 'Mars/Base' })).toThrow(
      'APP_TIMEZONE',
    );
  });
  it('does not make optional malformed SMTP configuration fatal to the rest of the API', () => {
    expect(
      validateEnv({ MAILER_SMTP_PORT: 'not-a-port' }).MAILER_SMTP_PORT,
    ).toBe('not-a-port');
  });
});

describe('BOOTSTRAP_SUPERADMIN_* validation', () => {
  it('allows both email and password to be unset or empty', () => {
    expect(() => validateEnv({})).not.toThrow();
    expect(() =>
      validateEnv({
        BOOTSTRAP_SUPERADMIN_EMAIL: '',
        BOOTSTRAP_SUPERADMIN_PASSWORD: '',
      }),
    ).not.toThrow();
  });

  it('rejects setting only one of email or password', () => {
    expect(() =>
      validateEnv({ BOOTSTRAP_SUPERADMIN_EMAIL: 'admin@example.com' }),
    ).toThrow(/must both be set together/);
    expect(() =>
      validateEnv({ BOOTSTRAP_SUPERADMIN_PASSWORD: 'StrongPassword123!' }),
    ).toThrow(/must both be set together/);
  });

  it('rejects an invalid email format', () => {
    expect(() =>
      validateEnv({
        BOOTSTRAP_SUPERADMIN_EMAIL: 'not-an-email',
        BOOTSTRAP_SUPERADMIN_PASSWORD: 'StrongPassword123!',
      }),
    ).toThrow(/BOOTSTRAP_SUPERADMIN_EMAIL/);
  });

  it('rejects a password shorter than 12 characters', () => {
    expect(() =>
      validateEnv({
        BOOTSTRAP_SUPERADMIN_EMAIL: 'admin@example.com',
        BOOTSTRAP_SUPERADMIN_PASSWORD: 'short',
      }),
    ).toThrow(/BOOTSTRAP_SUPERADMIN_PASSWORD/);
  });

  it('rejects a display name longer than 100 characters', () => {
    expect(() =>
      validateEnv({
        BOOTSTRAP_SUPERADMIN_EMAIL: 'admin@example.com',
        BOOTSTRAP_SUPERADMIN_PASSWORD: 'StrongPassword123!',
        BOOTSTRAP_SUPERADMIN_NAME: 'a'.repeat(101),
      }),
    ).toThrow(/BOOTSTRAP_SUPERADMIN_NAME/);
  });

  it('accepts valid bootstrap email and password with or without name', () => {
    const withoutName = validateEnv({
      BOOTSTRAP_SUPERADMIN_EMAIL: 'admin@example.com',
      BOOTSTRAP_SUPERADMIN_PASSWORD: 'StrongPassword123!',
    });
    expect(withoutName.BOOTSTRAP_SUPERADMIN_EMAIL).toBe('admin@example.com');
    expect(withoutName.BOOTSTRAP_SUPERADMIN_NAME).toBeUndefined();

    const withName = validateEnv({
      BOOTSTRAP_SUPERADMIN_EMAIL: 'admin@example.com',
      BOOTSTRAP_SUPERADMIN_PASSWORD: 'StrongPassword123!',
      BOOTSTRAP_SUPERADMIN_NAME: 'Platform Admin',
    });
    expect(withName.BOOTSTRAP_SUPERADMIN_NAME).toBe('Platform Admin');
  });
});
