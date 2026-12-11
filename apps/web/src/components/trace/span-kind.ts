import type { TraceSpanDto } from '@/lib/api/generated/api';

export type SpanKind = 'db' | 'http' | 'code';

const DB_KEY = /(^|[._])(db|sql|statement|query|collection|table)([._]|$)/i;
const HTTP_KEY = /(^|[._])(http|url|host|fetch)([._]|$)/i;

/** Tag keys whose value best summarizes a span, in priority order. */
const SUMMARY_KEYS = [
  'db.statement',
  'db.query.text',
  'statement',
  'query',
  'sql',
  'http.url',
  'url.full',
  'url',
  'http.target',
  'target',
];

const SQL_KEYS = ['db.statement', 'db.query.text', 'statement', 'sql', 'query'];

export function spanKind(span: TraceSpanDto): SpanKind {
  const keys = Object.keys(span.tags);
  if (keys.some((key) => DB_KEY.test(key))) return 'db';
  if (keys.some((key) => HTTP_KEY.test(key))) return 'http';
  return 'code';
}

export function spanLabel(span: TraceSpanDto): string {
  if (span.name) return span.name;
  return span.methodName
    ? `${span.className}.${span.methodName}`
    : span.className;
}

export function spanSummary(tags: TraceSpanDto['tags']): string | null {
  for (const key of SUMMARY_KEYS) {
    const value = tags[key];
    if (value !== undefined && value !== '') return String(value);
  }
  return null;
}

export function extractSqlStatement(tags: TraceSpanDto['tags']): string | null {
  for (const key of SQL_KEYS) {
    const value = tags[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

export function spanFailed(span: TraceSpanDto): boolean {
  return span.error !== null && span.error !== false;
}

export interface FlatSpan {
  /** Stable path id such as `0.2.1`. */
  id: string;
  span: TraceSpanDto;
  depth: number;
  /** Absolute start offset in ms, inherited from the parent when missing. */
  start: number;
  duration: number | null;
  selfMs: number;
}

export function computeSelfTime(span: TraceSpanDto, parentStart = 0): number {
  const total = span.durationMs ?? 0;
  if (total <= 0) return 0;
  if (span.children.length === 0) return total;
  const selfStart = span.startOffsetMs ?? parentStart;
  const intervals: Array<[number, number]> = [];
  for (const child of span.children) {
    const dur = child.durationMs ?? 0;
    if (dur <= 0) continue;
    const cs = child.startOffsetMs ?? selfStart;
    intervals.push([cs, cs + dur]);
  }
  if (intervals.length === 0) return total;
  intervals.sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let curStart = intervals[0][0];
  let curEnd = intervals[0][1];
  for (let i = 1; i < intervals.length; i++) {
    const [s, e] = intervals[i];
    if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      covered += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  covered += curEnd - curStart;
  return Math.max(0, total - covered);
}

/** Flattens the span tree in display order, skipping children of collapsed rows. */
export function flattenSpans(
  spans: readonly TraceSpanDto[],
  collapsed: ReadonlySet<string>,
): FlatSpan[] {
  const rows: FlatSpan[] = [];
  const visit = (
    nodes: readonly TraceSpanDto[],
    depth: number,
    parentId: string,
    parentStart: number,
  ) => {
    nodes.forEach((span, index) => {
      const id = parentId ? `${parentId}.${index}` : String(index);
      const start = span.startOffsetMs ?? parentStart;
      const selfMs = computeSelfTime(span, start);
      rows.push({ id, span, depth, start, duration: span.durationMs, selfMs });
      if (span.children.length > 0 && !collapsed.has(id)) {
        visit(span.children, depth + 1, id, start);
      }
    });
  };
  visit(spans, 0, '', 0);
  return rows;
}

export function flattenAllSpans(spans: readonly TraceSpanDto[]): FlatSpan[] {
  return flattenSpans(spans, new Set());
}

export function findCriticalPathIds(
  spans: readonly TraceSpanDto[],
): Set<string> {
  const path = new Set<string>();
  function pickHeaviest(
    nodes: readonly TraceSpanDto[],
    parentId: string,
    parentStart: number,
  ): void {
    if (nodes.length === 0) return;
    let bestIdx = 0;
    let bestScore = -1;
    nodes.forEach((span, index) => {
      const start = span.startOffsetMs ?? parentStart;
      const end = start + (span.durationMs ?? 0);
      const score = (span.durationMs ?? 0) * 1000 + end;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = index;
      }
    });
    const chosen = nodes[bestIdx];
    const id = parentId ? `${parentId}.${bestIdx}` : String(bestIdx);
    path.add(id);
    const start = chosen.startOffsetMs ?? parentStart;
    if (chosen.children.length > 0) {
      pickHeaviest(chosen.children, id, start);
    }
  }
  pickHeaviest(spans, '', 0);
  return path;
}

export function countSpans(spans: readonly TraceSpanDto[]): number {
  let count = 0;
  for (const span of spans) count += 1 + countSpans(span.children);
  return count;
}

/** The latest end time across the tree, used to size the time axis. */
export function maxSpanEnd(
  spans: readonly TraceSpanDto[],
  parentStart = 0,
): number {
  let max = 0;
  for (const span of spans) {
    const start = span.startOffsetMs ?? parentStart;
    max = Math.max(
      max,
      start + (span.durationMs ?? 0),
      maxSpanEnd(span.children, start),
    );
  }
  return max;
}

export function collectParentIds(
  spans: readonly TraceSpanDto[],
  parentId = '',
): string[] {
  const ids: string[] = [];
  spans.forEach((span, index) => {
    const id = parentId ? `${parentId}.${index}` : String(index);
    if (span.children.length > 0) {
      ids.push(id, ...collectParentIds(span.children, id));
    }
  });
  return ids;
}
