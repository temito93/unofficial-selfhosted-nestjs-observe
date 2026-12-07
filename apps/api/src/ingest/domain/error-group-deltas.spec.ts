import { describe, expect, it } from 'vitest';
import { errorGroupDeltas } from './error-group-deltas.js';
import type { ErrorOccurrence } from './telemetry.js';

const occurrence = (
  overrides: Partial<ErrorOccurrence> & Pick<ErrorOccurrence, 'occurredAt'>,
): ErrorOccurrence => ({
  fingerprint: 'f1',
  source: 'request',
  serviceId: 'svc',
  errorClass: 'TypeError',
  message: 'boom',
  stack: null,
  codeFrames: null,
  serviceVersion: null,
  culprit: 'GET /',
  executionId: 'e',
  traceId: 't',
  durationMs: 1,
  ...overrides,
});

const frames = (line: number) => [
  { file: '/app/src/a.ts', line, firstLine: line, lines: [`v${line}`] },
];

describe('errorGroupDeltas', () => {
  it('samples the latest occurrence whole, across releases in one group', () => {
    const v1 = occurrence({
      occurredAt: new Date('2026-12-07T10:00:00Z'),
      serviceVersion: '1.0.0',
      stack: 'TypeError: boom\n    at f (/app/src/a.ts:10:3)',
      codeFrames: frames(10),
      executionId: 'e1',
      traceId: 't1',
    });
    const v2 = occurrence({
      occurredAt: new Date('2026-12-07T10:05:00Z'),
      serviceVersion: '1.1.0',
      stack: 'TypeError: boom\n    at f (/app/src/a.ts:14:3)',
      codeFrames: frames(14),
      executionId: 'e2',
      traceId: 't2',
    });
    const older = occurrence({
      occurredAt: new Date('2026-12-07T09:00:00Z'),
      serviceVersion: '0.9.0',
      codeFrames: frames(3),
    });
    const [delta] = errorGroupDeltas([v1, v2, older]);
    expect(delta.sample).toBe(v2);
    expect(delta.count).toBe(3);
    expect(delta.firstSeenAt).toEqual(older.occurredAt);
    expect(delta.lastSeenAt).toEqual(v2.occurredAt);
  });

  it('orders groups by fingerprint and counts culprits', () => {
    const at = new Date('2026-12-07T10:00:00Z');
    const deltas = errorGroupDeltas([
      occurrence({ fingerprint: 'b', occurredAt: at }),
      occurrence({ fingerprint: 'a', occurredAt: at, culprit: 'x' }),
      occurrence({ fingerprint: 'a', occurredAt: at, culprit: 'x' }),
    ]);
    expect(deltas.map((d) => d.fingerprint)).toEqual(['a', 'b']);
    expect(deltas[0].culprits).toEqual(new Map([['x', 2]]));
  });
});
