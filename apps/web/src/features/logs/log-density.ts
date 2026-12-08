import type { LogItemDto, LogLevel } from '@/lib/api/generated/api';

export type LogCategory = 'all' | 'error' | 'warn' | 'other';

export interface DensityBucket {
  startMs: number;
  endMs: number;
  error: number;
  warn: number;
  other: number;
  total: number;
}

export interface LogDensitySummary {
  buckets: DensityBucket[];
  maxTotal: number;
  errorCount: number;
  warnCount: number;
  otherCount: number;
  startIso: string;
  endIso: string;
}

export const DENSITY_BUCKET_COUNT = 60;

export function classifyLogCategory(
  level: LogLevel | null,
): Exclude<LogCategory, 'all'> {
  if (level === 'error' || level === 'fatal') return 'error';
  if (level === 'warn') return 'warn';
  return 'other';
}

export function computeLogDensity(
  logs: readonly LogItemDto[],
): LogDensitySummary {
  let errorCount = 0;
  let warnCount = 0;
  let otherCount = 0;
  let minMs = Number.POSITIVE_INFINITY;
  let maxMs = Number.NEGATIVE_INFINITY;
  const parsed: Array<{
    ms: number;
    category: Exclude<LogCategory, 'all'>;
  }> = [];

  for (const log of logs) {
    const ms = Date.parse(log.timestamp);
    const category = classifyLogCategory(log.level);
    if (category === 'error') errorCount++;
    else if (category === 'warn') warnCount++;
    else otherCount++;
    if (Number.isFinite(ms)) {
      if (ms < minMs) minMs = ms;
      if (ms > maxMs) maxMs = ms;
    }
    parsed.push({ ms, category });
  }

  const end = Number.isFinite(maxMs) ? maxMs : 0;
  let start = Number.isFinite(minMs) ? minMs : end - 3_600_000;
  if (end - start < 60_000) {
    start = end - 3_600_000;
  }

  const span = Math.max(1, end - start);
  const step = span / DENSITY_BUCKET_COUNT;
  const buckets: DensityBucket[] = Array.from(
    { length: DENSITY_BUCKET_COUNT },
    (_, idx) => ({
      startMs: start + idx * step,
      endMs: start + (idx + 1) * step,
      error: 0,
      warn: 0,
      other: 0,
      total: 0,
    }),
  );

  for (const item of parsed) {
    if (!Number.isFinite(item.ms)) continue;
    const rawIdx = Math.floor(
      ((item.ms - start) / span) * DENSITY_BUCKET_COUNT,
    );
    const idx = Math.min(DENSITY_BUCKET_COUNT - 1, Math.max(0, rawIdx));
    const bucket = buckets[idx];
    bucket[item.category]++;
    bucket.total++;
  }

  let peak = 0;
  for (const bucket of buckets) {
    if (bucket.total > peak) peak = bucket.total;
  }

  return {
    buckets,
    maxTotal: Math.max(1, peak),
    errorCount,
    warnCount,
    otherCount,
    startIso: new Date(start).toISOString(),
    endIso: new Date(end).toISOString(),
  };
}
