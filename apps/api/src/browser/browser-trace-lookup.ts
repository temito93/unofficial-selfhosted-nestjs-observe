import { sql } from 'kysely';
import type { Db } from '../database/database.types.js';
import type { BrowserOriginDto } from '../telemetry/requests/requests.dto.js';

const HYPHENATED_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMPACT_HEX_32 = /^[0-9a-f]{32}$/i;

/** Normalizes 32-char hex or hyphenated UUID trace IDs to lowercase UUID format. */
export function normalizeTraceUuid(traceId: string): string | null {
  const trimmed = traceId.trim();
  if (HYPHENATED_UUID.test(trimmed)) return trimmed.toLowerCase();
  if (COMPACT_HEX_32.test(trimmed)) {
    const lower = trimmed.toLowerCase();
    return `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20)}`;
  }
  return null;
}

/**
 * Looks up originating browser fetch spans for a batch of trace IDs within one project.
 * Keys the returned map by both hyphenated UUID and compact 32-char hex.
 */
export async function findBrowserOriginsByTraceIds(
  db: Db,
  projectId: string,
  traceIds: readonly string[],
): Promise<Map<string, BrowserOriginDto[]>> {
  const uuids = [
    ...new Set(
      traceIds
        .map(normalizeTraceUuid)
        .filter((value): value is string => value !== null),
    ),
  ];
  const byTraceId = new Map<string, BrowserOriginDto[]>();
  if (uuids.length === 0) return byTraceId;

  const result = await sql<{
    trace_id: string;
    browser_application_id: string;
    browser_application_name: string;
    route: string;
    name: string;
    span_id: string;
    started_at: Date;
    duration_ms: number;
    status_code: number | null;
  }>`select br.trace_id::text as trace_id,
      br.browser_application_id::text as browser_application_id,
      ba.name as browser_application_name,
      br.route, br.name, br.span_id, br.started_at, br.duration_ms, br.status_code
    from browser_requests br
    join browser_applications ba on ba.id = br.browser_application_id
    where ba.project_id = ${projectId}
      and br.trace_id = ANY(${uuids}::uuid[])
    order by br.started_at asc`.execute(db);

  for (const row of result.rows) {
    const item: BrowserOriginDto = {
      browserApplicationId: row.browser_application_id,
      browserApplicationName: row.browser_application_name,
      route: row.route,
      name: row.name,
      spanId: row.span_id,
      startedAt: new Date(row.started_at).toISOString(),
      durationMs: Number(row.duration_ms),
      statusCode: row.status_code,
    };
    for (const key of [row.trace_id, row.trace_id.replace(/-/g, '')]) {
      const list = byTraceId.get(key) ?? [];
      list.push(item);
      byTraceId.set(key, list);
    }
  }
  return byTraceId;
}

/**
 * Selects the originating browser fetch span for a request from candidates sharing a trace ID:
 * matches exact `parentSpanId` first, then closest `startedAt` timestamp, then first candidate.
 */
export function matchBrowserOrigin(
  candidates: readonly BrowserOriginDto[] | undefined,
  parentSpanId: string | null | undefined,
  calledAtMs?: number,
): BrowserOriginDto | null {
  if (!candidates || candidates.length === 0) return null;
  if (parentSpanId) {
    const exact = candidates.find((origin) => origin.spanId === parentSpanId);
    if (exact) return exact;
  }
  if (calledAtMs !== undefined && Number.isFinite(calledAtMs)) {
    let best: BrowserOriginDto | null = null;
    let bestDelta = Infinity;
    for (const origin of candidates) {
      const startedMs = Date.parse(origin.startedAt);
      if (!Number.isFinite(startedMs)) continue;
      const delta = Math.abs(calledAtMs - startedMs);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = origin;
      }
    }
    if (best) return best;
  }
  return candidates[0];
}
