import { describe, expect, it } from 'vitest';
import { reportingPeriod } from './period.js';
import { renderWeeklyEmail } from './render.js';
import { mergeStats } from './report.js';
import { deliveryOutcome, mailReadiness } from './smtp-config.js';

describe('weekly report', () => {
  it('merges histogram counts instead of averaging percentiles', () => {
    const stats = mergeStats([
      { count: 100, errors: 2, min: 1, max: 2, histogram: [0, 100] },
      {
        count: 1,
        errors: 0,
        min: 1000,
        max: 1000,
        histogram: [
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1,
        ],
      },
    ]);
    expect(stats.count).toBe(101);
    expect(stats.errors).toBe(2);
    expect(stats.p95!).toBeLessThan(2);
    expect(mergeStats([]).p95).toBeNull();
  });
  it('escapes telemetry, removes upsells and has equivalent plain text', () => {
    const period = reportingPeriod(
      new Date('2026-12-07T10:00:00Z'),
      'UTC',
      '',
      false,
    )!;
    const email = renderWeeklyEmail(
      {
        period,
        projects: [
          {
            id: '1',
            name: '<script>Attack</script>',
            current: { count: 10, errors: 1, p95: 1400 },
            previous: { count: 0, errors: 0, p95: null },
            slowest: [{ name: 'GET /<img src=x>', p95: 1500 }],
          },
        ],
      },
      'https://monitor.example.test',
    );
    expect(email.html).toContain('&lt;script&gt;Attack&lt;/script&gt;');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('1.4s');
    expect(email.text).toContain('Requests: 10');
    expect(email.html).not.toMatch(/Events this period|Free keeps|See plans/);
    expect(() =>
      renderWeeklyEmail({ period, projects: [] }, 'javascript:alert(1)'),
    ).toThrow();
  });
  it('does not require optional SMTP to start the app, but distinguishes incomplete configuration', () => {
    expect(
      mailReadiness({
        host: '',
        port: 587,
        username: '',
        password: '',
        from: '',
        dashboardUrl: '',
      }),
    ).toBe('not_configured');
    expect(
      mailReadiness({
        host: 'smtp.example',
        port: 587,
        username: 'user',
        password: '',
        from: 'mail@example.test',
        dashboardUrl: 'https://monitor.example',
      }),
    ).toBe('invalid');
    expect(
      mailReadiness({
        host: 'smtp.example',
        port: 465,
        username: 'user',
        password: 'secret',
        from: 'mail@example.test',
        dashboardUrl: 'https://monitor.example',
      }),
    ).toBe('ready');
  });
  it('retries only confirmed non-acceptance, never ambiguous DATA timeout', () => {
    expect(deliveryOutcome({ code: 'ECONNREFUSED', command: 'CONN' })).toBe(
      'retryable',
    );
    expect(deliveryOutcome({ responseCode: 451, command: 'DATA' })).toBe(
      'retryable',
    );
    expect(
      deliveryOutcome({
        code: 'EAUTH',
        responseCode: 454,
        command: 'AUTH PLAIN',
      }),
    ).toBe('retryable');
    expect(deliveryOutcome({ responseCode: 550, command: 'RCPT TO' })).toBe(
      'failed',
    );
    expect(deliveryOutcome({ code: 'ETIMEDOUT', command: 'DATA' })).toBe(
      'unknown',
    );
    // Nodemailer also labels a final DATA acknowledgement timeout as CONN.
    expect(deliveryOutcome({ code: 'ETIMEDOUT', command: 'CONN' })).toBe(
      'unknown',
    );
  });
});
