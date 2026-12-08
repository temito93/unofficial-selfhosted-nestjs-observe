import { describe, expect, it } from 'vitest';
import {
  MAX_BEACON_BYTES,
  sanitizeBrowserBatch,
  sanitizeRoute,
  WITHHELD_MESSAGE,
} from './browser-batch.js';
import {
  generatePublicKey,
  normalizeOrigin,
  PUBLIC_KEY,
} from './browser-key.js';

const NOW = Date.parse('2026-12-08T10:00:00.000Z');
const VIEW_ID = '0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const VIEW_HEX = VIEW_ID.replaceAll('-', '');
const SECRETS = {
  pan: '4111111111111111',
  iban: 'GE29NB0000000101904917',
  email: 'payer@example.com',
  token: 'eyJhbGciOiJIUzI1NiJ9.secret-token',
  name: 'Nino Beridze',
  amount: '98765.43',
};

/** A beacon as @nestjs/observe-browser 0.1.2 builds it, with data planted everywhere. */
function beacon(): Record<string, unknown> {
  return {
    v: 1,
    sdk: '0.1.2',
    rel: 'merchant-front@1.4.0',
    env: 'production',
    sid: 'aZ09_sessionId-1',
    uid: SECRETS.email,
    sr: 1,
    ua: {
      b: 'Chrome',
      bv: '131',
      os: 'macOS',
      dc: 'desktop',
      raw: SECRETS.name,
    },
    views: [
      {
        id: VIEW_ID,
        rt: `/payments/${SECRETS.pan}?email=${SECRETS.email}`,
        url: `/payments/${SECRETS.pan}?email=${SECRETS.email}`,
        nav: 'load',
        at: '2026-12-08T09:59:00.000Z',
        vit: {
          lcp: 1234.5,
          inp: 80,
          cls: 0.02,
          fcp: 900,
          ttfb: 120,
          junk: SECRETS.amount,
        },
        ld: 2100,
        fm: 340,
        ec: 1,
        va: { lcp: { element: `#${SECRETS.name}` } },
        a: [{ url: `/assets/x.js?token=${SECRETS.token}`, kind: 'script' }],
        t: [
          {
            n: `POST /api/v2/intents/550e8400-e29b-41d4-a716-446655440000/refunds?iban=${SECRETS.iban}`,
            s: '00f067aa0ba902b7',
            so: 150,
            d: 220,
            sc: 201,
            m: 'POST',
            h: 'API.Example.com',
            p: 1,
            ui: `button#pay-${SECRETS.name}`,
          },
          {
            n: 'GET https://api.example.com/api/v2/cards/4111111111111111',
            s: '1111111111111111',
            so: 10,
            d: 5,
            sc: 0,
            m: 'GET',
            p: 1,
            tr: 'abcdefabcdefabcdefabcdefabcdef12',
          },
          {
            n: 'button.pay',
            s: '2222222222222222',
            so: 1,
            d: 1,
            k: 'click',
            p: 0,
          },
          { n: 'not a request', s: '3333333333333333', so: 1, d: 1, p: 0 },
          { n: 'GET /x', s: 'zz', so: 1, d: 1, p: 0 },
        ],
      },
      {
        id: 'not-a-uuid',
        rt: '/x',
        nav: 'load',
        at: '2026-12-08T09:59:00.000Z',
      },
      { id: VIEW_ID, rt: '/x', nav: 'load', at: '2020-01-01T00:00:00.000Z' },
    ],
    errors: [
      {
        vid: VIEW_ID,
        cls: 'TypeError',
        msg: `Cannot read card ${SECRETS.pan} of ${SECRETS.email}`,
        st: `TypeError: Cannot read card ${SECRETS.pan}\n    at pay (https://m.example.com/assets/index-4f2a.js?token=${SECRETS.token}:1:2345)`,
        fr: [
          {
            fn: 'pay',
            u: `https://user:pw@m.example.com/assets/index-4f2a.js?token=${SECRETS.token}`,
            l: 1,
            c: 2345,
            di: 'debug-id',
          },
          { fn: `<${SECRETS.email}>`, u: '/assets/vendor.js', l: 3, c: 4 },
          { fn: 'x', u: 'chrome-extension://abc/inject.js', l: 1, c: 1 },
        ],
        h: false,
        at: '2026-12-08T09:59:30.000Z',
        rt: `/payments/${SECRETS.pan}`,
        tg: { iban: SECRETS.iban },
        bc: [{ k: 'click', o: 10, m: `input#${SECRETS.email}` }],
        cz: [{ cls: 'Error', msg: SECRETS.name, st: SECRETS.token }],
        url: `/payments?email=${SECRETS.email}`,
        ref: `https://bank.example.com/${SECRETS.iban}`,
        ex: { amount: SECRETS.amount },
      },
      {
        cls: 'AppError',
        msg: 'PAYMENT_DECLINED',
        h: true,
        at: '2026-12-08T09:59:31.000Z',
      },
      { cls: 'X', msg: 'y', h: 'yes', at: '2026-12-08T09:59:31.000Z' },
    ],
    spans: [
      {
        vid: VIEW_ID,
        s: '4444444444444444',
        n: SECRETS.name,
        at: '2026-12-08T09:59:00.000Z',
        d: 1,
      },
    ],
    crashes: [{ lid: VIEW_ID, at: '2026-12-08T09:59:00.000Z' }],
  };
}

describe('browser beacon allowlist', () => {
  it('keeps diagnostics and drops every planted value', () => {
    const batch = sanitizeBrowserBatch(JSON.stringify(beacon()), NOW);
    expect(batch).not.toBeNull();
    const json = JSON.stringify(batch);
    for (const [key, secret] of Object.entries(SECRETS))
      expect(json, key).not.toContain(secret);
    expect(json).not.toContain('debug-id');
    expect(json).not.toContain('chrome-extension');
    expect(batch!.context).toEqual({
      sessionId: 'aZ09_sessionId-1',
      release: 'merchant-front@1.4.0',
      environment: 'production',
      browser: 'Chrome',
      os: 'macOS',
      device: 'desktop',
    });
  });

  it('stores route templates, vitals and the requests that can reach a backend trace', () => {
    const batch = sanitizeBrowserBatch(beacon(), NOW)!;
    expect(batch.views).toHaveLength(1);
    const [view] = batch.views;
    expect(view.route).toBe('/payments/:id');
    expect(view).toMatchObject({
      id: VIEW_ID,
      navigation: 'load',
      lcpMs: 1234.5,
      inpMs: 80,
      cls: 0.02,
      fcpMs: 900,
      ttfbMs: 120,
      loadMs: 2100,
      busyMs: 340,
      errorCount: 1,
    });
    expect(view.requests).toEqual([
      {
        viewId: VIEW_ID,
        spanId: '00f067aa0ba902b7',
        traceId: VIEW_ID,
        startedAt: new Date('2026-12-08T09:59:00.150Z'),
        route: '/payments/:id',
        name: 'POST /api/v2/intents/:id/refunds',
        method: 'POST',
        host: 'api.example.com',
        statusCode: 201,
        durationMs: 220,
        propagated: true,
      },
      expect.objectContaining({
        spanId: '1111111111111111',
        name: 'GET /api/v2/cards/:id',
        statusCode: 0,
        traceId: 'abcdefab-cdef-abcd-efab-cdefabcdef12',
      }),
    ]);
    expect(VIEW_HEX).toHaveLength(32);
  });

  it('keeps an error class, its frames as script paths and only error codes as messages', () => {
    const [error, coded] = sanitizeBrowserBatch(beacon(), NOW)!.errors;
    expect(error).toMatchObject({
      viewId: VIEW_ID,
      className: 'TypeError',
      message: WITHHELD_MESSAGE,
      handled: false,
      route: '/payments/:id',
      causes: ['Error'],
      frames: [
        { fn: 'pay', path: '/assets/index-4f2a.js', line: 1, column: 2345 },
        { fn: '?', path: '/assets/vendor.js', line: 3, column: 4 },
      ],
    });
    expect(error.fingerprint).toMatch(/^[0-9a-f]{32}$/);
    expect(coded).toMatchObject({
      className: 'AppError',
      message: 'PAYMENT_DECLINED',
      handled: true,
      frames: [],
    });
    expect(sanitizeBrowserBatch(beacon(), NOW)!.errors).toHaveLength(2);
  });

  it('groups an error across builds by class, code and functions, not bundle names', () => {
    const one = beacon();
    const two = beacon();
    const frames = (
      two.errors as Array<{ fr: Array<{ u: string; c: number }> }>
    )[0].fr;
    frames[0].u = 'https://m.example.com/assets/index-9b1c.js';
    frames[0].c = 77;
    expect(sanitizeBrowserBatch(one, NOW)!.errors[0].fingerprint).toBe(
      sanitizeBrowserBatch(two, NOW)!.errors[0].fingerprint,
    );
  });

  it('refuses what is not a v1 beacon and oversized bodies', () => {
    expect(sanitizeBrowserBatch('{', NOW)).toBeNull();
    expect(sanitizeBrowserBatch('[]', NOW)).toBeNull();
    expect(sanitizeBrowserBatch({ ...beacon(), v: 2 }, NOW)).toBeNull();
    expect(
      sanitizeBrowserBatch({ ...beacon(), sid: 'has space' }, NOW),
    ).toBeNull();
    expect(
      sanitizeBrowserBatch('x'.repeat(MAX_BEACON_BYTES + 1), NOW),
    ).toBeNull();
    expect(sanitizeBrowserBatch({ v: 1, sid: 's' }, NOW)).toEqual({
      context: {
        sessionId: 's',
        release: null,
        environment: null,
        browser: null,
        os: null,
        device: null,
      },
      views: [],
      errors: [],
    });
  });

  it('caps views, errors and requests per beacon', () => {
    const many = beacon();
    const [first] = many.views as Array<Record<string, unknown>>;
    many.views = Array.from({ length: 30 }, (_, i) => ({
      ...first,
      id: `0193a1b2-c3d4-7e5f-8a9b-${String(i).padStart(12, '0')}`,
      t: Array.from({ length: 150 }, (_, j) => ({
        n: 'GET /x',
        s: (j + 1).toString(16).padStart(16, '0'),
        so: 1,
        d: 1,
        p: 1,
      })),
    }));
    many.errors = Array.from(
      { length: 30 },
      () => (beacon().errors as unknown[])[1],
    );
    const batch = sanitizeBrowserBatch(many, NOW)!;
    expect(batch.views).toHaveLength(20);
    expect(batch.views[0].requests).toHaveLength(100);
    expect(batch.errors).toHaveLength(20);
  });

  it('folds routes into templates', () => {
    expect(sanitizeRoute('/orders/:orderId')).toBe('/orders/:orderId');
    expect(sanitizeRoute('/orders/12345/items?x=1#y')).toBe(
      '/orders/:id/items',
    );
    expect(sanitizeRoute(`/u/${SECRETS.email}`)).toBe('/u/:param');
    expect(sanitizeRoute('orders')).toBeNull();
  });
});

describe('browser public keys and origins', () => {
  it('generates distinct pk_ keys', () => {
    const keys = new Set(Array.from({ length: 50 }, generatePublicKey));
    expect(keys.size).toBe(50);
    for (const key of keys) expect(key).toMatch(PUBLIC_KEY);
  });

  it('accepts exact origins only', () => {
    expect(normalizeOrigin('https://merchant.example.com')).toBe(
      'https://merchant.example.com',
    );
    expect(normalizeOrigin('http://localhost:4003/')).toBe(
      'http://localhost:4003',
    );
    expect(normalizeOrigin('https://merchant.example.com/path')).toBeNull();
    expect(normalizeOrigin('ftp://x.example.com')).toBeNull();
    expect(normalizeOrigin('*')).toBeNull();
  });
});
