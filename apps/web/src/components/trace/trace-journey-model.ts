import type { CodeFrameTone } from '@/components/trace/code-frames';
import {
  extractSqlStatement,
  flattenAllSpans,
  spanFailed,
  spanKind,
  spanLabel,
  spanSummary,
  type FlatSpan,
} from '@/components/trace/span-kind';
import type {
  JobDetailDto,
  LogItemDto,
  LogLevel,
  RequestDetailDto,
  TraceDetailDto,
  WireErrorDto,
} from '@/lib/api/generated/api';
import {
  describeCodeFrames,
  extractLogSourceInfo,
  type CodeFrameView,
} from '@/lib/code-frames';
import { formatDuration } from '@/lib/format';

export type JourneyTone = 'primary' | 'success' | 'warning' | 'error' | 'muted';
export type JourneyNodeIcon =
  'browser' | 'service' | 'db' | 'external' | 'job' | 'log';

export type JourneySubstepKind =
  'PG SQL' | 'HTTP OUT' | 'SPAN' | 'LOG' | 'WARN' | 'ERROR';

export interface JourneySubstep {
  id: string;
  depth: number;
  kind: JourneySubstepKind;
  title: string;
  startOffsetMs: number;
  durationMs: number | null;
  barPct: number;
  tone: JourneyTone;
  badge: string;
  target: string;
  outcome: string;
  sql?: string | null;
  sourceLocation?: string | null;
  sourceBasename?: string | null;
  codeFrames?: CodeFrameView[];
  codeFrameTone?: CodeFrameTone;
  codeFrameTopMarker?: string;
  log?: { level: LogLevel | null; text: string; offsetMs: number };
  tags?: Record<string, unknown>;
  isFocused?: boolean;
}

export interface JourneyNode {
  id: string;
  step: string;
  executionId?: string;
  kind: 'browser' | 'request' | 'job' | 'db' | 'external' | 'log-service';
  kindLabel: string;
  icon: JourneyNodeIcon;
  label: string;
  subtitle: string;
  durationMs: number;
  sharePct: number;
  startOffsetMs: number;
  exitMs: number;
  tone: JourneyTone;
  statusLabel: string;
  fromLabel: string;
  col: number;
  row: number;
  failed: boolean;
  substeps: JourneySubstep[];
}

export interface JourneyEdge {
  id: string;
  fromId: string;
  toId: string;
  startMs: number;
  endMs: number;
  tone: JourneyTone;
  isReturn?: boolean;
}

export interface JourneyDiagnosis {
  tone: JourneyTone;
  badge: string;
  summary: string;
  jumpLabel: string;
  jumpNodeIdx: number;
  jumpSubIdx: number;
}

export interface TraceJourney {
  traceId: string;
  totalMs: number;
  rawTotalMs: number;
  columnCount: number;
  rowCount: number;
  nodes: JourneyNode[];
  edges: JourneyEdge[];
  diagnosis: JourneyDiagnosis;
  initialNodeIdx: number;
  initialSubIdx: number;
}

const SLOW_EXECUTION_MS = 1000;
const SLOW_SUBSTEP_MS = 500;

interface NormalizedExecution {
  id: string;
  kind: 'request' | 'job';
  applicationId: string;
  serviceId: string;
  calledAtMs: number;
  durationMs: number;
  failed: boolean;
  label: string;
  subtitle: string;
  statusLabel: string;
  kindLabel: string;
  icon: JourneyNodeIcon;
  error: WireErrorDto | null;
  spans: FlatSpan[];
  tags: Record<string, string | number | boolean>;
}

function logToneForLevel(level: LogLevel | null): JourneyTone {
  if (level === 'fatal' || level === 'error') return 'error';
  if (level === 'warn') return 'warning';
  if (level === 'log') return 'success';
  return 'muted';
}

function codeFrameToneForLevel(level: LogLevel | null): CodeFrameTone {
  if (level === 'fatal' || level === 'error') return 'error';
  if (level === 'warn') return 'warn';
  if (level === 'log') return 'log';
  return 'debug';
}

function executionTone(failed: boolean, durationMs: number): JourneyTone {
  if (failed) return 'error';
  if (durationMs >= SLOW_EXECUTION_MS) return 'warning';
  return 'success';
}

function substepTone(failed: boolean, durationMs: number | null): JourneyTone {
  if (failed) return 'error';
  if (durationMs !== null && durationMs >= SLOW_SUBSTEP_MS) return 'warning';
  return 'success';
}

function basenameOf(path: string | null | undefined): string | null {
  if (!path) return null;
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return slash === -1 ? path : path.slice(slash + 1);
}

function normalizeRequest(
  req: RequestDetailDto,
  names?: ReadonlyMap<string, string>,
): NormalizedExecution {
  const statusFailed = req.statusCode !== null && req.statusCode >= 400;
  const failed = req.hasError || statusFailed;
  const route = req.url ?? req.operationId;
  return {
    id: req.id,
    kind: 'request',
    applicationId: req.applicationId,
    serviceId: req.serviceId,
    calledAtMs: Date.parse(req.calledAt) || 0,
    durationMs: Math.max(0, req.durationMs),
    failed,
    label: names?.get(req.applicationId) ?? req.serviceId,
    subtitle: req.method ? `${req.method} ${route}` : route,
    statusLabel:
      req.statusCode !== null ? String(req.statusCode) : failed ? 'ERR' : 'OK',
    kindLabel: `${req.protocol.toUpperCase()} REQUEST`,
    icon: 'service',
    error: req.error,
    spans: flattenAllSpans(req.trace),
    tags: req.tags,
  };
}

function normalizeJob(
  job: JobDetailDto,
  names?: ReadonlyMap<string, string>,
): NormalizedExecution {
  const failed = job.status === 'failed' || job.error !== null;
  return {
    id: job.id,
    kind: 'job',
    applicationId: job.applicationId,
    serviceId: job.serviceId,
    calledAtMs: Date.parse(job.calledAt) || 0,
    durationMs: Math.max(0, job.durationMs),
    failed,
    label: names?.get(job.applicationId) ?? job.serviceId,
    subtitle: `${job.queue}/${job.name}`,
    statusLabel: job.status === 'failed' ? 'FAILED' : 'OK',
    kindLabel: 'QUEUE / CRON JOB',
    icon: 'job',
    error: job.error,
    spans: flattenAllSpans(job.trace),
    tags: job.tags,
  };
}

const DB_SYSTEM_LABELS: Readonly<Record<string, string>> = {
  postgresql: 'PostgreSQL',
  postgres: 'PostgreSQL',
  pg: 'PostgreSQL',
  mysql: 'MySQL',
  mysql2: 'MySQL',
  mariadb: 'MySQL',
  mssql: 'SQL Server',
  'microsoft.sql_server': 'SQL Server',
  sqlserver: 'SQL Server',
  mongodb: 'MongoDB',
  redis: 'Redis',
  sqlite: 'SQLite',
};

function extractDbSystem(
  tags: Record<string, string | number | boolean>,
): string {
  const sys =
    tags['db.system.name'] ??
    tags['db.system'] ??
    tags['db.type'] ??
    tags.system;
  if (typeof sys === 'string' && sys.trim()) {
    const trimmed = sys.trim();
    return DB_SYSTEM_LABELS[trimmed.toLowerCase()] ?? trimmed;
  }
  return 'PostgreSQL';
}

function extractHttpTarget(
  tags: Record<string, string | number | boolean>,
  fallbackLabel: string,
): string {
  const host =
    tags['http.host'] ??
    tags['server.address'] ??
    tags.host ??
    tags['net.peer.name'];
  if (typeof host === 'string' && host.trim()) {
    const port = tags['server.port'] ?? tags['net.peer.port'];
    if (
      typeof port === 'number' &&
      Number.isFinite(port) &&
      port !== 80 &&
      port !== 443
    ) {
      return `${host.trim()}:${Math.trunc(port)}`;
    }
    return host.trim();
  }
  const url = tags['http.url'] ?? tags['url.full'] ?? tags.url ?? tags.target;
  if (typeof url === 'string' && url.trim()) {
    try {
      return new URL(url.trim()).host || fallbackLabel;
    } catch {
      return url.trim();
    }
  }
  return fallbackLabel;
}

function filterDisplayTags(
  tags: Record<string, string | number | boolean>,
): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(tags)) {
    if (k === 'db.statement' || k === 'db.query.text') continue;
    out[k] = v;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

function substepsForSpanList(
  spans: readonly FlatSpan[],
  execOffsetMs: number,
  execDurationMs: number,
): JourneySubstep[] {
  const safeDur = Math.max(1, execDurationMs);
  return spans.map(({ id, span, depth, start, duration }) => {
    const kind = spanKind(span);
    const failed = spanFailed(span);
    const tone = substepTone(failed, duration);
    const sql = kind === 'db' ? extractSqlStatement(span.tags) : null;
    const summary = spanSummary(span.tags);
    const label = spanLabel(span);
    const err =
      span.error && typeof span.error === 'object' ? span.error : null;
    const errorFrames = err
      ? describeCodeFrames(err.stack, err.codeFrames)
      : [];

    const substepKind: JourneySubstepKind =
      kind === 'db' ? 'PG SQL' : kind === 'http' ? 'HTTP OUT' : 'SPAN';
    const statusCode =
      span.tags['http.response.status_code'] ??
      span.tags['http.status_code'] ??
      span.tags.status_code;
    const badge = failed
      ? statusCode !== undefined
        ? `${String(statusCode)} ERR`
        : 'ERR'
      : statusCode !== undefined
        ? String(statusCode)
        : duration !== null
          ? formatDuration(duration)
          : 'OK';

    const outcome = err
      ? `${err.cls ? `${err.cls}: ` : ''}${err.message || 'Span failed'}`
      : failed
        ? 'Span reported an error'
        : kind === 'db'
          ? 'Query completed'
          : kind === 'http'
            ? statusCode !== undefined
              ? `HTTP ${String(statusCode)} completed`
              : 'Outgoing call completed'
            : 'Completed';

    const topFrame = errorFrames[0];
    const loc = topFrame ? `${topFrame.file}:${topFrame.line}` : null;

    return {
      id: `span:${id}`,
      depth,
      kind: substepKind,
      title: label,
      startOffsetMs: execOffsetMs + start,
      durationMs: duration,
      barPct:
        duration !== null
          ? Math.min(100, Math.max(3, Math.round((duration / safeDur) * 100)))
          : 3,
      tone,
      badge,
      target:
        summary ??
        (kind === 'db'
          ? extractDbSystem(span.tags)
          : kind === 'http'
            ? extractHttpTarget(span.tags, label)
            : label),
      outcome,
      sql,
      sourceLocation: loc,
      sourceBasename: basenameOf(loc),
      codeFrames: errorFrames.length > 0 ? errorFrames : undefined,
      codeFrameTone: errorFrames.length > 0 ? 'error' : undefined,
      codeFrameTopMarker: errorFrames.length > 0 ? 'Thrown at' : undefined,
      tags: filterDisplayTags(span.tags),
    };
  });
}

function substepFromLog(log: LogItemDto, traceStartMs: number): JourneySubstep {
  const ts = Date.parse(log.timestamp);
  const offsetMs = Number.isFinite(ts) ? Math.max(0, ts - traceStartMs) : 0;
  const level = log.level ?? 'log';
  const kind: JourneySubstepKind =
    level === 'fatal' || level === 'error'
      ? 'ERROR'
      : level === 'warn'
        ? 'WARN'
        : 'LOG';
  const tone = logToneForLevel(log.level);
  const { sourceLocation, sourceBasename, frameView, remainingAttributes } =
    extractLogSourceInfo(log.attributes);

  return {
    id: `log:${log.id}`,
    depth: 0,
    kind,
    title: log.text,
    startOffsetMs: offsetMs,
    durationMs: null,
    barPct: 4,
    tone,
    badge: (log.level ?? 'log').toUpperCase(),
    target: log.context
      ? `Logger (${log.context})`
      : `Logger (${log.serviceId})`,
    outcome: sourceLocation ?? 'Log event recorded',
    sourceLocation,
    sourceBasename,
    codeFrames: frameView ? [frameView] : undefined,
    codeFrameTone: codeFrameToneForLevel(log.level),
    codeFrameTopMarker: 'Logged at',
    log: { level: log.level, text: log.text, offsetMs },
    tags: remainingAttributes ?? undefined,
  };
}

function intervalDistanceMs(
  tsMs: number,
  startMs: number,
  durationMs: number,
): number {
  const endMs = startMs + durationMs;
  if (tsMs < startMs) return startMs - tsMs;
  if (tsMs > endMs) return tsMs - endMs;
  return 0;
}

const LOG_MATCH_WINDOW_BEFORE_MS = 50;
const LOG_MATCH_WINDOW_AFTER_MS = 500;
const LOG_MATCH_MAX_DISTANCE_MS = 2000;

function pickBestMatchingExecution(
  log: LogItemDto,
  matching: readonly NormalizedExecution[],
): NormalizedExecution | null {
  if (matching.length === 1) return matching[0];

  if (log.spanId) {
    const bySpan = matching.find((exec) =>
      exec.spans.some((s) => s.span.spanId === log.spanId),
    );
    if (bySpan) return bySpan;
  }

  const logMs = Date.parse(log.timestamp);
  if (!Number.isFinite(logMs)) return null;

  const enclosed = matching.filter(
    (exec) =>
      logMs >= exec.calledAtMs - LOG_MATCH_WINDOW_BEFORE_MS &&
      logMs <= exec.calledAtMs + exec.durationMs + LOG_MATCH_WINDOW_AFTER_MS,
  );
  const candidates = enclosed.length > 0 ? enclosed : matching;

  let best: NormalizedExecution | null = null;
  let bestDist = Infinity;
  for (const exec of candidates) {
    const dist = intervalDistanceMs(logMs, exec.calledAtMs, exec.durationMs);
    const better =
      dist < bestDist ||
      (dist === bestDist &&
        best !== null &&
        exec.calledAtMs <= logMs &&
        exec.calledAtMs > best.calledAtMs);
    if (better) {
      best = exec;
      bestDist = dist;
    }
  }

  if (
    !best ||
    (enclosed.length === 0 && bestDist > LOG_MATCH_MAX_DISTANCE_MS)
  ) {
    return null;
  }
  return best;
}

function assignLogsToExecutions(
  logs: readonly LogItemDto[],
  executions: readonly NormalizedExecution[],
): { byExec: Map<string, LogItemDto[]>; orphanLogs: LogItemDto[] } {
  const byExec = new Map<string, LogItemDto[]>();
  const orphanLogs: LogItemDto[] = [];
  for (const exec of executions) byExec.set(exec.id, []);

  for (const log of logs) {
    const matching = executions.filter(
      (exec) =>
        exec.applicationId === log.applicationId ||
        exec.serviceId === log.serviceId,
    );
    if (matching.length === 0) {
      orphanLogs.push(log);
      continue;
    }
    const chosen = pickBestMatchingExecution(log, matching);
    if (chosen) {
      byExec.get(chosen.id)?.push(log);
    } else {
      orphanLogs.push(log);
    }
  }
  return { byExec, orphanLogs };
}

function buildDownstreamNodes(
  execNodes: JourneyNode[],
  executions: readonly NormalizedExecution[],
  traceTotalMs: number,
  nextStepNum: number,
): { downstreamNodes: JourneyNode[]; downstreamEdges: JourneyEdge[] } {
  interface TargetBucket {
    key: string;
    kind: 'db' | 'external';
    icon: JourneyNodeIcon;
    kindLabel: string;
    label: string;
    callerNodeId: string;
    callerCol: number;
    callerLabel: string;
    minStartMs: number;
    maxEndMs: number;
    totalDurationMs: number;
    callCount: number;
    failed: boolean;
    substeps: JourneySubstep[];
  }

  const buckets = new Map<string, TargetBucket>();

  executions.forEach((exec, idx) => {
    const callerNode = execNodes[idx];
    if (!callerNode) return;
    const execSubsteps = substepsForSpanList(
      exec.spans,
      callerNode.startOffsetMs,
      exec.durationMs,
    );

    exec.spans.forEach((flat, spanIdx) => {
      const sk = spanKind(flat.span);
      if (sk !== 'db' && sk !== 'http') return;
      const targetLabel =
        sk === 'db'
          ? extractDbSystem(flat.span.tags)
          : extractHttpTarget(flat.span.tags, spanLabel(flat.span));
      const key = `${callerNode.id}::${sk}::${targetLabel}`;
      const startMs = callerNode.startOffsetMs + flat.start;
      const dur = flat.duration ?? 0;
      const endMs = startMs + dur;
      const failed = spanFailed(flat.span);
      const sub = execSubsteps[spanIdx];

      const existing = buckets.get(key);
      if (existing) {
        existing.callCount += 1;
        existing.totalDurationMs += dur;
        existing.minStartMs = Math.min(existing.minStartMs, startMs);
        existing.maxEndMs = Math.max(existing.maxEndMs, endMs);
        existing.failed = existing.failed || failed;
        if (sub) existing.substeps.push({ ...sub, depth: 0 });
      } else {
        buckets.set(key, {
          key,
          kind: sk === 'db' ? 'db' : 'external',
          icon: sk === 'db' ? 'db' : 'external',
          kindLabel: sk === 'db' ? 'DATABASE' : 'EXTERNAL HTTP',
          label: targetLabel,
          callerNodeId: callerNode.id,
          callerCol: callerNode.col,
          callerLabel: `${callerNode.step} ${callerNode.label}`,
          minStartMs: startMs,
          maxEndMs: endMs,
          totalDurationMs: dur,
          callCount: 1,
          failed,
          substeps: sub ? [{ ...sub, depth: 0 }] : [],
        });
      }
    });
  });

  // Sort downstream buckets chronologically and place each directly to the right of its caller
  const sorted = [...buckets.values()].sort(
    (a, b) => a.minStartMs - b.minStartMs,
  );
  const nextRowByCol = new Map<number, number>();
  for (const node of execNodes) {
    nextRowByCol.set(
      node.col,
      Math.max(nextRowByCol.get(node.col) ?? 1, node.row + 1),
    );
  }

  const downstreamNodes: JourneyNode[] = [];
  const downstreamEdges: JourneyEdge[] = [];

  sorted.forEach((bucket, i) => {
    const step = String(nextStepNum + i).padStart(2, '0');
    const nodeId = `target:${i}:${bucket.key}`;
    const tone = executionTone(bucket.failed, bucket.totalDurationMs);
    const sharePct = Math.min(
      100,
      Math.max(1, Math.round((bucket.totalDurationMs / traceTotalMs) * 100)),
    );
    const noun = bucket.kind === 'db' ? 'query' : 'call';
    const plural = bucket.kind === 'db' ? 'queries' : 'calls';
    const targetCol = bucket.callerCol + 1;
    const targetRow = nextRowByCol.get(targetCol) ?? 1;
    nextRowByCol.set(targetCol, targetRow + 1);

    downstreamNodes.push({
      id: nodeId,
      step,
      kind: bucket.kind,
      kindLabel: bucket.kindLabel,
      icon: bucket.icon,
      label: bucket.label,
      subtitle: `${bucket.callCount} ${bucket.callCount === 1 ? noun : plural}`,
      durationMs: Math.round(bucket.totalDurationMs * 100) / 100,
      sharePct,
      startOffsetMs: bucket.minStartMs,
      exitMs: bucket.maxEndMs,
      tone,
      statusLabel: bucket.failed ? 'FAIL' : 'OK',
      fromLabel: bucket.callerLabel,
      col: targetCol,
      row: targetRow,
      failed: bucket.failed,
      substeps: bucket.substeps,
    });

    downstreamEdges.push({
      id: `edge:${bucket.callerNodeId}->${nodeId}`,
      fromId: bucket.callerNodeId,
      toId: nodeId,
      startMs: bucket.minStartMs,
      endMs: Math.max(bucket.minStartMs + 1, bucket.maxEndMs),
      tone,
    });
  });

  return { downstreamNodes, downstreamEdges };
}

function resolveExecutionHierarchy(
  trace: TraceDetailDto,
  rawExecutions: readonly NormalizedExecution[],
): {
  parentExecIdxByExecIdx: Map<number, number>;
  isEntryRootByExecIdx: Map<number, boolean>;
} {
  const hasBrowser = Boolean(trace.browserRequests?.length);
  const browserSpanIds = new Set(
    (trace.browserRequests ?? []).map((b) => b.spanId),
  );
  const parentExecIdxByExecIdx = new Map<number, number>();
  const isEntryRootByExecIdx = new Map<number, boolean>();

  for (let idx = 0; idx < rawExecutions.length; idx++) {
    if (idx === 0) {
      isEntryRootByExecIdx.set(idx, true);
      continue;
    }
    const exec = rawExecutions[idx];
    const parentSpanId =
      typeof exec.tags['trace.parent_span_id'] === 'string'
        ? exec.tags['trace.parent_span_id']
        : null;
    const isDirectBrowserCall =
      hasBrowser && parentSpanId !== null && browserSpanIds.has(parentSpanId);
    const isLaterEntryRequest =
      exec.kind === 'request' &&
      rawExecutions[0].kind === 'request' &&
      exec.applicationId === rawExecutions[0].applicationId &&
      exec.calledAtMs >=
        rawExecutions[0].calledAtMs + rawExecutions[0].durationMs;

    if (isDirectBrowserCall || isLaterEntryRequest) {
      isEntryRootByExecIdx.set(idx, true);
      continue;
    }

    // Find nearest enclosing execution from another service
    let enclosingIdx = -1;
    for (let p = idx - 1; p >= 0; p--) {
      const parent = rawExecutions[p];
      if (parent.applicationId === exec.applicationId) continue;
      if (
        exec.calledAtMs >= parent.calledAtMs - 10 &&
        exec.calledAtMs <= parent.calledAtMs + parent.durationMs + 50
      ) {
        enclosingIdx = p;
        break;
      }
    }
    if (enclosingIdx !== -1) {
      parentExecIdxByExecIdx.set(idx, enclosingIdx);
      continue;
    }

    // If this is a delayed background job triggered after an earlier request, attach to the nearest prior entry request
    let fallbackIdx = 0;
    if (exec.kind === 'job') {
      for (let p = idx - 1; p >= 0; p--) {
        if (
          rawExecutions[p].kind === 'request' &&
          rawExecutions[p].calledAtMs <= exec.calledAtMs
        ) {
          fallbackIdx = p;
          break;
        }
      }
    }
    parentExecIdxByExecIdx.set(idx, fallbackIdx);
  }

  return { parentExecIdxByExecIdx, isEntryRootByExecIdx };
}

export interface ScopedTraceResult {
  trace: TraceDetailDto;
  hasSiblings: boolean;
  totalExecutions: number;
  scopedExecutions: number;
}

/**
 * When a trace contains multiple sibling top-level requests (e.g. a browser page view
 * whose periodic polling shared one `traceId`), scopes the trace down to the single
 * request chain containing `focusExecutionId` or `focusLogId`.
 */
export function scopeTraceToFocus(
  trace: TraceDetailDto,
  options?: {
    focusExecutionId?: string;
    focusLogId?: string;
  },
): ScopedTraceResult {
  const rawExecutions: NormalizedExecution[] = [
    ...trace.requests.map((r) => normalizeRequest(r)),
    ...trace.jobs.map((j) => normalizeJob(j)),
  ].sort((a, b) => a.calledAtMs - b.calledAtMs);

  const totalExecutions = rawExecutions.length;
  if (
    totalExecutions <= 1 ||
    (!options?.focusExecutionId && !options?.focusLogId)
  ) {
    return {
      trace,
      hasSiblings: false,
      totalExecutions,
      scopedExecutions: totalExecutions,
    };
  }

  const { byExec } = assignLogsToExecutions(trace.logs, rawExecutions);

  let targetIdx = -1;
  if (options.focusExecutionId) {
    targetIdx = rawExecutions.findIndex(
      (e) => e.id === options.focusExecutionId,
    );
  } else if (options.focusLogId) {
    for (let i = 0; i < rawExecutions.length; i++) {
      const assigned = byExec.get(rawExecutions[i].id);
      if (assigned?.some((l) => l.id === options.focusLogId)) {
        targetIdx = i;
        break;
      }
    }
  }

  if (targetIdx === -1) {
    return {
      trace,
      hasSiblings: false,
      totalExecutions,
      scopedExecutions: totalExecutions,
    };
  }

  const { parentExecIdxByExecIdx } = resolveExecutionHierarchy(
    trace,
    rawExecutions,
  );

  const rootOf = (idx: number): number => {
    let cur = idx;
    const seen = new Set<number>();
    while (parentExecIdxByExecIdx.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = parentExecIdxByExecIdx.get(cur)!;
    }
    return cur;
  };

  const targetRootIdx = rootOf(targetIdx);
  const scopedIds = new Set<string>();
  for (let i = 0; i < rawExecutions.length; i++) {
    if (rootOf(i) === targetRootIdx) {
      scopedIds.add(rawExecutions[i].id);
    }
  }

  if (scopedIds.size >= totalExecutions) {
    return {
      trace,
      hasSiblings: false,
      totalExecutions,
      scopedExecutions: totalExecutions,
    };
  }

  const rootExec = rawExecutions[targetRootIdx];
  const parentSpanId =
    typeof rootExec.tags['trace.parent_span_id'] === 'string'
      ? rootExec.tags['trace.parent_span_id']
      : null;
  const matchedBrowser = parentSpanId
    ? trace.browserRequests?.find((br) => br.spanId === parentSpanId)
    : undefined;
  let closestBrowser = matchedBrowser;
  if (!closestBrowser && trace.browserRequests?.length) {
    let bestDelta = Infinity;
    for (const br of trace.browserRequests) {
      const startedMs = Date.parse(br.startedAt);
      const delta = Number.isFinite(startedMs)
        ? Math.abs(rootExec.calledAtMs - startedMs)
        : Infinity;
      if (delta < bestDelta) {
        bestDelta = delta;
        closestBrowser = br;
      }
    }
    closestBrowser ??= trace.browserRequests[0];
  }
  const scopedBrowser = closestBrowser ? [closestBrowser] : undefined;

  const scopedLogIds = new Set<string>();
  for (const id of scopedIds) {
    for (const log of byExec.get(id) ?? []) {
      scopedLogIds.add(log.id);
    }
  }
  if (options.focusLogId) scopedLogIds.add(options.focusLogId);

  return {
    trace: {
      traceId: trace.traceId,
      requests: trace.requests.filter((r) => scopedIds.has(r.id)),
      jobs: trace.jobs.filter((j) => scopedIds.has(j.id)),
      logs: trace.logs.filter((l) => scopedLogIds.has(l.id)),
      browserRequests: scopedBrowser,
    },
    hasSiblings: true,
    totalExecutions,
    scopedExecutions: scopedIds.size,
  };
}

/**
 * Projects a correlated trace (`requests`, `jobs`, `logs`, spans, error frames)
 * into a zero-overlap horizontal Journey graph + per-node chronological call tree.
 */
export function buildTraceJourney(
  trace: TraceDetailDto,
  options?: {
    applicationNames?: ReadonlyMap<string, string>;
    focusLogId?: string;
    focusExecutionId?: string;
  },
): TraceJourney {
  const names = options?.applicationNames;
  const rawExecutions: NormalizedExecution[] = [
    ...trace.requests.map((r) => normalizeRequest(r, names)),
    ...trace.jobs.map((j) => normalizeJob(j, names)),
  ].sort((a, b) => a.calledAtMs - b.calledAtMs);

  const logTimes = trace.logs
    .map((l) => Date.parse(l.timestamp))
    .filter((t) => Number.isFinite(t));

  const minExecMs =
    rawExecutions.length > 0
      ? Math.min(...rawExecutions.map((e) => e.calledAtMs))
      : logTimes.length > 0
        ? Math.min(...logTimes)
        : 0;

  const maxExecEndMs =
    rawExecutions.length > 0
      ? Math.max(...rawExecutions.map((e) => e.calledAtMs + e.durationMs))
      : logTimes.length > 0
        ? Math.max(...logTimes)
        : 0;

  const maxLogMs = logTimes.length > 0 ? Math.max(...logTimes) : maxExecEndMs;
  const rawTotalMs = Math.max(0, Math.max(maxExecEndMs, maxLogMs) - minExecMs);
  const totalMs = Math.max(1, rawTotalMs);

  const { byExec, orphanLogs } = assignLogsToExecutions(
    trace.logs,
    rawExecutions,
  );

  const browserOrigin = trace.browserRequests?.[0] ?? null;
  const stepOffset = browserOrigin ? 1 : 0;

  const browserNodes: JourneyNode[] = browserOrigin
    ? [
        {
          id: `browser:${browserOrigin.spanId}`,
          step: '01',
          kind: 'browser',
          kindLabel: 'FRONTEND · Browser',
          icon: 'browser',
          label: browserOrigin.browserApplicationName,
          subtitle: browserOrigin.route,
          durationMs: browserOrigin.durationMs,
          sharePct: Math.min(
            100,
            Math.max(4, Math.round((browserOrigin.durationMs / totalMs) * 100)),
          ),
          startOffsetMs: 0,
          exitMs: Math.max(1, browserOrigin.durationMs),
          tone:
            browserOrigin.statusCode !== null && browserOrigin.statusCode >= 500
              ? 'error'
              : 'primary',
          statusLabel:
            browserOrigin.statusCode !== null
              ? String(browserOrigin.statusCode)
              : 'FETCH',
          fromLabel: 'User browser',
          col: 1,
          row: 1,
          failed:
            browserOrigin.statusCode !== null &&
            browserOrigin.statusCode >= 500,
          substeps: [
            {
              id: `browser-fetch:${browserOrigin.spanId}`,
              depth: 0,
              kind: 'HTTP OUT',
              title: browserOrigin.name,
              startOffsetMs: 0,
              durationMs: browserOrigin.durationMs,
              barPct: 100,
              tone:
                browserOrigin.statusCode !== null &&
                browserOrigin.statusCode >= 500
                  ? 'error'
                  : 'primary',
              badge:
                browserOrigin.statusCode !== null
                  ? String(browserOrigin.statusCode)
                  : 'FETCH',
              target: browserOrigin.name,
              outcome: `Page route: ${browserOrigin.route}`,
            },
          ],
        },
      ]
    : [];

  // Build execution nodes with parent-aware columns & rows
  let entryRowCount = 0;
  let downstreamExecRowCount = 0;
  const { parentExecIdxByExecIdx, isEntryRootByExecIdx } =
    resolveExecutionHierarchy(trace, rawExecutions);

  const execNodes: JourneyNode[] = rawExecutions.map((exec, idx) => {
    const startOffsetMs = Math.max(0, exec.calledAtMs - minExecMs);
    const exitMs = startOffsetMs + exec.durationMs;
    const isEntryCol = idx === 0 || (isEntryRootByExecIdx.get(idx) ?? false);
    const col = (isEntryCol ? 1 : 2) + stepOffset;
    const row = isEntryCol ? ++entryRowCount : ++downstreamExecRowCount;
    const parentExecIdx = parentExecIdxByExecIdx.get(idx);
    const parentExec =
      parentExecIdx !== undefined ? rawExecutions[parentExecIdx] : undefined;
    const parentStep =
      parentExecIdx !== undefined
        ? String(parentExecIdx + 1 + stepOffset).padStart(2, '0')
        : undefined;

    const spanSubsteps = substepsForSpanList(
      exec.spans,
      startOffsetMs,
      exec.durationMs,
    );
    const logSubsteps = (byExec.get(exec.id) ?? []).map((l) =>
      substepFromLog(l, minExecMs),
    );

    const errorSubsteps: JourneySubstep[] = [];
    if (exec.error) {
      const frames = describeCodeFrames(
        exec.error.stack,
        exec.error.codeFrames,
      );
      const top = frames[0];
      const loc = top ? `${top.file}:${top.line}` : null;
      errorSubsteps.push({
        id: `error:${exec.id}`,
        depth: 0,
        kind: 'ERROR',
        title: `${exec.error.cls ?? 'Error'}${exec.error.message ? `: ${exec.error.message}` : ''}`,
        startOffsetMs: exitMs,
        durationMs: null,
        barPct: 6,
        tone: 'error',
        badge: 'THROWN',
        target: exec.subtitle,
        outcome: loc ?? 'Exception captured',
        sourceLocation: loc,
        sourceBasename: basenameOf(loc),
        codeFrames: frames.length > 0 ? frames : undefined,
        codeFrameTone: 'error',
        codeFrameTopMarker: 'Thrown at',
        tags: exec.error.tags,
      });
    }

    const substeps = [...spanSubsteps, ...logSubsteps, ...errorSubsteps].sort(
      (a, b) => a.startOffsetMs - b.startOffsetMs,
    );

    return {
      id: `exec:${exec.id}`,
      step: String(idx + 1 + stepOffset).padStart(2, '0'),
      executionId: exec.id,
      kind: exec.kind,
      kindLabel: exec.kindLabel,
      icon: exec.icon,
      label: exec.label,
      subtitle: exec.subtitle,
      durationMs: exec.durationMs,
      sharePct: Math.min(
        100,
        Math.max(2, Math.round((exec.durationMs / totalMs) * 100)),
      ),
      startOffsetMs,
      exitMs,
      tone: executionTone(exec.failed, exec.durationMs),
      statusLabel: exec.statusLabel,
      fromLabel: isEntryCol
        ? browserOrigin
          ? `01 ${browserOrigin.browserApplicationName} (${browserOrigin.route})`
          : 'Inbound entry'
        : `${parentStep ?? '01'} ${parentExec?.label ?? rawExecutions[0].label}`,
      col,
      row,
      failed: exec.failed,
      substeps,
    };
  });

  // Edges between browser/root execution and downstream executions
  const execEdges: JourneyEdge[] = [];
  execNodes.forEach((node, idx) => {
    if (isEntryRootByExecIdx.get(idx) && browserNodes[0]) {
      execEdges.push({
        id: `edge:${browserNodes[0].id}->${node.id}`,
        fromId: browserNodes[0].id,
        toId: node.id,
        startMs: node.startOffsetMs,
        endMs: Math.max(node.startOffsetMs + 1, node.exitMs),
        tone: idx === 0 ? 'primary' : node.tone,
      });
      return;
    }
    const parentIdx = parentExecIdxByExecIdx.get(idx);
    if (parentIdx !== undefined && execNodes[parentIdx]) {
      const parentNode = execNodes[parentIdx];
      execEdges.push({
        id: `edge:${parentNode.id}->${node.id}`,
        fromId: parentNode.id,
        toId: node.id,
        startMs: node.startOffsetMs,
        endMs: Math.max(node.startOffsetMs + 1, node.exitMs),
        tone: node.tone,
      });
    }
  });

  // Downstream DB / HTTP targets from spans
  const { downstreamNodes, downstreamEdges } = buildDownstreamNodes(
    execNodes,
    rawExecutions,
    totalMs,
    execNodes.length + 1 + stepOffset,
  );

  // Orphan logs (or log-only traces with no request/job rows)
  const logOnlyNodes: JourneyNode[] = [];
  if (orphanLogs.length > 0) {
    const grouped = new Map<string, LogItemDto[]>();
    for (const log of orphanLogs) {
      const k = log.applicationId || log.serviceId;
      const list = grouped.get(k) ?? [];
      list.push(log);
      grouped.set(k, list);
    }
    const baseCol =
      execNodes.length === 0
        ? 1 + stepOffset
        : Math.max(
            ...execNodes.map((n) => n.col),
            ...downstreamNodes.map((n) => n.col),
          );
    let r = 1;
    for (const [, group] of grouped) {
      const subs = group.map((l) => substepFromLog(l, minExecMs));
      const anyErr = subs.some((s) => s.tone === 'error');
      const anyWarn = subs.some((s) => s.tone === 'warning');
      const first = group[0];
      const startOffsetMs = subs[0]?.startOffsetMs ?? 0;
      const exitMs = subs[subs.length - 1]?.startOffsetMs ?? startOffsetMs;
      const idxNum = execNodes.length + downstreamNodes.length + stepOffset + r;
      logOnlyNodes.push({
        id: `logs:${first.applicationId || first.serviceId}`,
        step: String(idxNum).padStart(2, '0'),
        kind: 'log-service',
        kindLabel: 'CORRELATED LOGS',
        icon: 'log',
        label: names?.get(first.applicationId) ?? first.serviceId,
        subtitle: `${subs.length} ${subs.length === 1 ? 'log line' : 'log lines'}`,
        durationMs: Math.max(0, exitMs - startOffsetMs),
        sharePct: 100,
        startOffsetMs,
        exitMs,
        tone: anyErr ? 'error' : anyWarn ? 'warning' : 'success',
        statusLabel: anyErr ? 'ERR' : anyWarn ? 'WARN' : 'LOG',
        fromLabel: execNodes[0]
          ? `${execNodes[0].step} ${execNodes[0].label}`
          : browserNodes[0]
            ? `01 ${browserNodes[0].label}`
            : 'Trace log',
        col: execNodes.length === 0 ? 1 + stepOffset : baseCol,
        row: execNodes.length === 0 ? r : downstreamNodes.length + r,
        failed: anyErr,
        substeps: subs,
      });
      const logCaller = execNodes[0] ?? browserNodes[0];
      if (logCaller) {
        execEdges.push({
          id: `edge:${logCaller.id}->logs:${r}`,
          fromId: logCaller.id,
          toId: logOnlyNodes[logOnlyNodes.length - 1].id,
          startMs: startOffsetMs,
          endMs: Math.max(startOffsetMs + 1, exitMs),
          tone: anyErr ? 'error' : anyWarn ? 'warning' : 'success',
        });
      }
      r += 1;
    }
  }

  const unsortedRest = [...execNodes, ...downstreamNodes, ...logOnlyNodes].map(
    (node, order) => ({ node, order }),
  );
  unsortedRest.sort((a, b) => {
    if (a.node.startOffsetMs !== b.node.startOffsetMs) {
      return a.node.startOffsetMs - b.node.startOffsetMs;
    }
    if (a.node.col !== b.node.col) return a.node.col - b.node.col;
    return a.order - b.order;
  });

  const nodes = [...browserNodes, ...unsortedRest.map((item) => item.node)];
  const edges = [...execEdges, ...downstreamEdges];

  const byId = new Map<string, JourneyNode>();
  nodes.forEach((node, idx) => {
    node.step = String(idx + 1).padStart(2, '0');
    byId.set(node.id, node);
  });

  for (const node of nodes) {
    const callerEdge = edges.find((e) => !e.isReturn && e.toId === node.id);
    const caller = callerEdge ? byId.get(callerEdge.fromId) : undefined;
    if (!caller) continue;
    node.fromLabel =
      caller.kind === 'browser' && browserOrigin
        ? `${caller.step} ${caller.label} (${browserOrigin.route})`
        : `${caller.step} ${caller.label}`;
  }

  // Assign column rows top-to-bottom in chronological order, then center single-node columns
  const byCol = new Map<number, JourneyNode[]>();
  for (const node of nodes) {
    const list = byCol.get(node.col) ?? [];
    list.push(node);
    byCol.set(node.col, list);
  }
  for (const colNodes of byCol.values()) {
    colNodes.forEach((node, i) => {
      node.row = i + 1;
    });
  }

  const maxRow = Math.max(...nodes.map((n) => n.row), 1);
  if (maxRow > 1) {
    const centerRow = Math.ceil(maxRow / 2);
    for (const [col, colNodes] of byCol) {
      if (colNodes.length !== 1) continue;
      const single = colNodes[0];
      const callerEdge = edges.find((e) => !e.isReturn && e.toId === single.id);
      const caller = callerEdge ? byId.get(callerEdge.fromId) : undefined;
      const callerColCount = caller ? (byCol.get(caller.col)?.length ?? 0) : 0;
      if (caller && caller.col === col - 1 && callerColCount > 1) {
        single.row = caller.row;
      } else {
        single.row = centerRow;
      }
    }
  }

  // Return edge back to entry node when multiple nodes exist
  const anyFailure = nodes.some((n) => n.failed);
  if (nodes.length >= 2) {
    const failingReturn = [...nodes]
      .reverse()
      .find((n) => n.failed && n.id !== nodes[0].id);
    const tailNode = failingReturn ?? nodes[nodes.length - 1];
    if (tailNode.id !== nodes[0].id) {
      edges.push({
        id: `edge:return:${tailNode.id}->${nodes[0].id}`,
        fromId: tailNode.id,
        toId: nodes[0].id,
        startMs: tailNode.exitMs,
        endMs: totalMs,
        tone: anyFailure ? 'error' : 'success',
        isReturn: true,
      });
    }
  }

  // Root-cause / diagnosis summary
  const firstFailedNodeIdx = nodes.findIndex((n) => n.failed);
  let diagnosis: JourneyDiagnosis;
  if (firstFailedNodeIdx !== -1) {
    // Prefer leaf failing target (DB/external HTTP) over caller if present
    const leafFailIdx = nodes.findIndex(
      (n, i) => i > 0 && n.failed && (n.kind === 'db' || n.kind === 'external'),
    );
    const jumpNodeIdx = leafFailIdx !== -1 ? leafFailIdx : firstFailedNodeIdx;
    const jumpNode = nodes[jumpNodeIdx];
    const failSubIdx = Math.max(
      0,
      jumpNode.substeps.findIndex((s) => s.tone === 'error'),
    );
    const failSub = jumpNode.substeps[failSubIdx];
    const loc = failSub?.sourceBasename ? ` · ${failSub.sourceBasename}` : '';
    diagnosis = {
      tone: 'error',
      badge: 'ROOT CAUSE',
      summary: `${jumpNode.label} (${jumpNode.statusLabel}) · ${formatDuration(jumpNode.durationMs)} (${jumpNode.sharePct}%)${loc}`,
      jumpLabel: `Jump to Step ${jumpNode.step} →`,
      jumpNodeIdx,
      jumpSubIdx: failSubIdx,
    };
  } else {
    const slowestIdx = nodes.reduce(
      (best, node, i) => (node.durationMs > nodes[best].durationMs ? i : best),
      0,
    );
    const slowest = nodes[slowestIdx];
    const sqlCount = nodes.reduce(
      (sum, n) => sum + n.substeps.filter((s) => s.kind === 'PG SQL').length,
      0,
    );
    const isSlow = rawTotalMs >= SLOW_EXECUTION_MS;
    diagnosis = {
      tone: isSlow ? 'warning' : 'success',
      badge: isSlow ? 'SLOW TRACE' : 'HEALTHY',
      summary: `${formatDuration(rawTotalMs)} end-to-end · ${nodes.length} ${nodes.length === 1 ? 'hop' : 'hops'} · ${sqlCount} SQL · ${trace.logs.length} ${trace.logs.length === 1 ? 'log' : 'logs'}`,
      jumpLabel:
        isSlow && slowest
          ? `Inspect Slowest (${slowest.step}) →`
          : 'Inspect Entry →',
      jumpNodeIdx: isSlow ? slowestIdx : 0,
      jumpSubIdx: 0,
    };
  }

  // Resolve initial focus node/substep
  let initialNodeIdx = diagnosis.jumpNodeIdx;
  let initialSubIdx = diagnosis.jumpSubIdx;

  if (options?.focusLogId) {
    const targetId = `log:${options.focusLogId}`;
    for (let ni = 0; ni < nodes.length; ni++) {
      const si = nodes[ni].substeps.findIndex((s) => s.id === targetId);
      if (si !== -1) {
        nodes[ni].substeps[si].isFocused = true;
        initialNodeIdx = ni;
        initialSubIdx = si;
        break;
      }
    }
  } else if (options?.focusExecutionId) {
    const ei = nodes.findIndex(
      (n) => n.executionId === options.focusExecutionId,
    );
    if (ei !== -1) {
      initialNodeIdx = ei;
      const errSi = nodes[ei].substeps.findIndex((s) => s.tone === 'error');
      initialSubIdx = errSi !== -1 ? errSi : 0;
    }
  }

  const columnCount = Math.max(...nodes.map((n) => n.col), 1);

  return {
    traceId: trace.traceId,
    totalMs,
    rawTotalMs,
    columnCount,
    rowCount: maxRow,
    nodes,
    edges,
    diagnosis,
    initialNodeIdx: Math.max(0, initialNodeIdx),
    initialSubIdx: Math.max(0, initialSubIdx),
  };
}
