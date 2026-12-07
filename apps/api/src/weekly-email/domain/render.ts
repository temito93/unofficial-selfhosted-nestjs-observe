import type { ReportSnapshot, Stats } from './report.js';
import { dashboardUrl } from './smtp-config.js';
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
const duration = (n: number | null) =>
  n === null
    ? '—'
    : n >= 1000
      ? `${(n / 1000).toFixed(1)}s`
      : `${Math.round(n)}ms`;
const rate = (s: Stats) => (s.count ? s.errors / s.count : 0);
function change(
  n: number | null,
  b: number | null,
  lower = false,
  points = false,
): string {
  if (n === null) return '';
  if (b === null || b === 0) return n === 0 ? ' (unchanged)' : ' (new)';
  const delta = points ? (n - b) * 100 : ((n - b) / b) * 100;
  if (Math.abs(delta) < 0.005) return ' (unchanged)';
  const label = `${delta > 0 ? '+' : ''}${delta.toFixed(1)}${points ? 'pp' : '%'}`;
  return ` (${label}${lower ? (delta < 0 ? ' better' : ' worse') : ''})`;
}
export function renderWeeklyEmail(
  snapshot: ReportSnapshot,
  url: string,
): { subject: string; html: string; text: string } {
  const link = dashboardUrl(url);
  const { period, projects } = snapshot;
  const subject = `Observe weekly report · ${period.key}`;
  const description =
    'What your services did last week, next to the week before.';
  const blocks = projects.map((p) => {
    const rows = [
      [
        'Requests',
        p.current.count.toLocaleString('en-US'),
        change(p.current.count, p.previous.count),
      ],
      [
        'Error rate',
        `${(rate(p.current) * 100).toFixed(2)}%`,
        change(
          p.current.count ? rate(p.current) : null,
          p.previous.count ? rate(p.previous) : null,
          true,
          true,
        ),
      ],
      [
        'p95 latency',
        duration(p.current.p95),
        change(p.current.p95, p.previous.p95, true),
      ],
    ];
    const slow = p.slowest.map((s) => `${s.name} (${duration(s.p95)})`);
    return {
      html: `<h2 style="margin:36px 0 20px;color:#fff;font:700 22px Arial,sans-serif;overflow-wrap:anywhere">${esc(p.name)}</h2><table role="presentation" style="width:100%;border-collapse:collapse;font:16px/1.7 Consolas,monospace;table-layout:fixed">${rows.map(([label, value, delta]) => `<tr><td style="width:32%;padding:8px 0;vertical-align:top;color:#a3a3a3">${label}</td><td style="padding:8px 0;color:#fff;overflow-wrap:anywhere">${value}<span style="color:#a3a3a3">${esc(delta)}</span></td></tr>`).join('')}<tr><td style="padding:8px 0;vertical-align:top;color:#a3a3a3">Slowest</td><td style="padding:8px 0;color:#fff;overflow-wrap:anywhere;word-break:break-word">${slow.length ? slow.map((s) => esc(s)).join('<br><br>') : 'No HTTP requests'}</td></tr></table>`,
      text: `${p.name}\n${rows.map(([label, value, delta]) => `${label}: ${value}${delta}`).join('\n')}\nSlowest (p95): ${slow.join('; ') || 'No HTTP requests'}`,
    };
  });
  const country = period.country ? `${period.country} · ` : '';
  const footer = `Numbers cover Monday to Monday in ${period.timeZone}, from the same aggregates the dashboard charts read. Slowest routes use p95 latency.`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head><body style="margin:0;padding:24px 12px;background:#070607;color:#fff"><table role="presentation" style="width:100%;border-collapse:collapse"><tr><td align="center"><table role="presentation" style="width:100%;max-width:720px;border:3px solid #303030;border-radius:36px;background:#111112;border-spacing:0;overflow:hidden"><tr><td style="height:4px;background:#e8274e;border-radius:32px 32px 0 0"></td></tr><tr><td style="padding:40px 28px"><p style="margin:0 0 28px;color:#ff345c;font:700 16px Consolas,monospace;letter-spacing:2px">{ OBSERVE / WEEKLY }_</p><h1 style="margin:0 0 20px;font:700 30px/1.2 Arial,sans-serif;color:#fff">Your week of ${period.key}</h1><p style="font:16px/1.7 Consolas,monospace;color:#b8b8b8">${description}</p><p style="font:13px/1.6 Consolas,monospace;color:#a3a3a3">${esc(country + period.timeZone)}</p>${blocks.map((b) => b.html).join('') || '<p>No projects configured.</p>'}<table role="presentation" style="margin:32px 0;border-spacing:0"><tr><td style="background:#fff;border-radius:40px"><a href="${esc(link)}" style="display:inline-block;padding:18px 30px;color:#080808;font:700 16px Arial,sans-serif;text-decoration:none">Open the dashboard</a></td></tr></table><p style="margin:32px 0 0;padding-top:24px;border-top:1px solid #303030;color:#a3a3a3;font:13px/1.8 Consolas,monospace">${esc(footer)}</p></td></tr></table></td></tr></table></body></html>`;
  return {
    subject,
    html,
    text: `Your week of ${period.key}\n${description}\n${country + period.timeZone}\n\n${blocks.map((b) => b.text).join('\n\n')}\n\nOpen the dashboard: ${link}\n\n${footer}`,
  };
}
