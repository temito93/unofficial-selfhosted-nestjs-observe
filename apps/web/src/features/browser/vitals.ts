/** Web Vitals thresholds (web.dev): good at or below the first, poor above the second. */
export const VITAL_THRESHOLDS = {
  lcpMs: [2500, 4000],
  inpMs: [200, 500],
  cls: [0.1, 0.25],
  fcpMs: [1800, 3000],
  ttfbMs: [800, 1800],
} as const;

export type VitalName = keyof typeof VITAL_THRESHOLDS;
export type VitalRating = 'good' | 'needs-improvement' | 'poor';

export function rateVital(
  name: VitalName,
  value: number | null | undefined,
): VitalRating | null {
  if (value === null || value === undefined) return null;
  const [good, poor] = VITAL_THRESHOLDS[name];
  return value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor';
}

export function formatVital(
  name: VitalName,
  value: number | null | undefined,
): string {
  if (value === null || value === undefined) return '—';
  if (name === 'cls') return value.toFixed(3);
  return value >= 1000
    ? `${(value / 1000).toFixed(2)} s`
    : `${Math.round(value)} ms`;
}

/** One origin per line or comma; trailing slashes dropped, duplicates removed. */
export function parseOrigins(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,]+/)
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
  ];
}
