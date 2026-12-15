import { describe, expect, it } from 'vitest';
import type { BrowserOriginDto } from '../telemetry/requests/requests.dto.js';
import {
  matchBrowserOrigin,
  normalizeTraceUuid,
} from './browser-trace-lookup.js';

function origin(overrides: Partial<BrowserOriginDto>): BrowserOriginDto {
  return {
    browserApplicationId: 'br-1',
    browserApplicationName: 'backoffice-front',
    route: '/overview',
    name: 'GET /api/otc',
    spanId: 'span-1',
    startedAt: '2026-12-11T10:00:00.000Z',
    durationMs: 50,
    statusCode: 200,
    ...overrides,
  };
}

describe('normalizeTraceUuid', () => {
  it('normalizes 32-char compact hex and hyphenated UUIDs', () => {
    expect(normalizeTraceUuid('01A265A7082D7D87A52FC918577F7B77')).toBe(
      '01a265a7-082d-7d87-a52f-c918577f7b77',
    );
    expect(normalizeTraceUuid('01A265A7-082D-7D87-A52F-C918577F7B77')).toBe(
      '01a265a7-082d-7d87-a52f-c918577f7b77',
    );
    expect(normalizeTraceUuid('not-a-trace-id')).toBeNull();
  });
});

describe('matchBrowserOrigin', () => {
  const candidates = [
    origin({
      spanId: 'span-first',
      route: '/overview',
      startedAt: '2026-12-11T10:00:00.000Z',
      statusCode: 502,
    }),
    origin({
      spanId: 'span-second',
      route: '/orders',
      startedAt: '2026-12-11T10:00:15.000Z',
      statusCode: 200,
    }),
  ];

  it('matches the exact browser span when parentSpanId is present', () => {
    const matched = matchBrowserOrigin(
      candidates,
      'span-second',
      Date.parse('2026-12-11T10:00:00.010Z'),
    );
    expect(matched?.spanId).toBe('span-second');
    expect(matched?.route).toBe('/orders');
  });

  it('falls back to the closest browser span by timestamp when parentSpanId is absent', () => {
    const matched = matchBrowserOrigin(
      candidates,
      null,
      Date.parse('2026-12-11T10:00:15.008Z'),
    );
    expect(matched?.spanId).toBe('span-second');
    expect(matched?.statusCode).toBe(200);
  });

  it('returns null when no candidates exist', () => {
    expect(matchBrowserOrigin([], 'span-first')).toBeNull();
    expect(matchBrowserOrigin(undefined, null)).toBeNull();
  });
});
