import { describe, expect, it } from 'vitest';
import { reportingPeriod } from './period.js';

describe('local weekly reporting period', () => {
  it('waits for Monday 09:00 in the configured timezone', () => {
    expect(
      reportingPeriod(
        new Date('2026-12-07T04:59:00Z'),
        'Asia/Tbilisi',
        'GE',
        true,
      ),
    ).toBeNull();
    const period = reportingPeriod(
      new Date('2026-12-07T05:00:00Z'),
      'Asia/Tbilisi',
      'GE',
      true,
    )!;
    expect(period.key).toBe('2026-11-30');
    expect(period.from).toBe('2026-11-29T20:00:00.000Z');
    expect(period.to).toBe('2026-12-06T20:00:00.000Z');
  });
  it('uses DST-aware boundaries and can recover during the current week', () => {
    const period = reportingPeriod(
      new Date('2026-03-10T14:00:00Z'),
      'America/New_York',
      'US',
      true,
    )!;
    expect(period.key).toBe('2026-03-02');
    expect((Date.parse(period.to) - Date.parse(period.from)) / 3600000).toBe(
      167,
    );
    expect(period.from).toBe('2026-03-02T05:00:00.000Z');
    expect(period.to).toBe('2026-03-09T04:00:00.000Z');
  });
  it('supports UTC, year rollover, arbitrary country and preview before send time', () => {
    const period = reportingPeriod(
      new Date('2027-01-04T01:00:00Z'),
      'UTC',
      'UZ',
      false,
    )!;
    expect(period.key).toBe('2026-12-28');
    expect(period.previousFrom).toBe('2026-12-21T00:00:00.000Z');
    expect(period.country).toBe('UZ');
    expect(() =>
      reportingPeriod(new Date(), 'Not/A_Zone', '', false),
    ).toThrow();
  });
});
