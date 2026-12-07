import { histogramQuantiles } from '../../ingest/domain/latency-histogram.js';
import type { ReportPeriod } from './period.js';
export interface Stats {
  count: number;
  errors: number;
  p95: number | null;
}
export interface StatGroup {
  count: number;
  errors: number;
  min: number;
  max: number;
  histogram: number[];
}
export interface ProjectReport {
  id: string;
  name: string;
  current: Stats;
  previous: Stats;
  slowest: Array<{ name: string; p95: number }>;
}
export interface ReportSnapshot {
  period: ReportPeriod;
  projects: ProjectReport[];
}
export function mergeStats(rows: StatGroup[]): Stats {
  const histogram: number[] = [];
  let count = 0,
    errors = 0,
    min = Infinity,
    max = 0;
  for (const row of rows) {
    count += row.count;
    errors += row.errors;
    min = Math.min(min, row.min);
    max = Math.max(max, row.max);
    row.histogram.forEach((n, i) => {
      histogram[i] = (histogram[i] ?? 0) + n;
    });
  }
  return {
    count,
    errors,
    p95: count
      ? histogramQuantiles(
          Array.from({ length: histogram.length }, (_, i) => histogram[i] ?? 0),
          [0.95],
          min,
          max,
        )[0]
      : null,
  };
}
export function canonicalRecipients(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim().toLowerCase()))];
}
