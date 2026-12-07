import type { ErrorOccurrence } from './telemetry.js';

/** What one batch adds to an error group. */
export interface ErrorGroupDelta {
  fingerprint: string;
  /**
   * The batch's most recent occurrence of the group. Its stack, source context,
   * version and execution are written together as the group's sample, never mixed
   * with another occurrence's.
   */
  sample: ErrorOccurrence;
  count: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  culprits: Map<string, number>;
}

/** Sums a batch's occurrences per fingerprint, ordered by fingerprint (upsert lock order). */
export function errorGroupDeltas(errors: ErrorOccurrence[]): ErrorGroupDelta[] {
  const deltas = new Map<string, ErrorGroupDelta>();
  for (const error of errors) {
    const key = error.fingerprint;
    const delta = deltas.get(key);
    if (!delta) {
      deltas.set(key, {
        fingerprint: error.fingerprint,
        sample: error,
        count: 1,
        firstSeenAt: error.occurredAt,
        lastSeenAt: error.occurredAt,
        culprits: new Map([[error.culprit, 1]]),
      });
      continue;
    }
    delta.count++;
    if (error.occurredAt < delta.firstSeenAt)
      delta.firstSeenAt = error.occurredAt;
    if (error.occurredAt > delta.lastSeenAt) {
      delta.lastSeenAt = error.occurredAt;
      delta.sample = error;
    }
    delta.culprits.set(
      error.culprit,
      (delta.culprits.get(error.culprit) ?? 0) + 1,
    );
  }
  return [...deltas.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, delta]) => delta);
}
