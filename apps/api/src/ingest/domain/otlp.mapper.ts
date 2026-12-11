import { isRecord } from './wire-readers.js';
import type {
  LogLevel,
  Primitive,
  Protocol,
  Tags,
  WireError,
  WireJobSnapshot,
  WireLogEntry,
  WireRequestSnapshot,
  WireTelemetryBatch,
  WireTraceNode,
} from './wire.js';

const MAX_SERVICE_ID_LENGTH = 100;
const MAX_SERVICE_VERSION_LENGTH = 50;
const COMPACT_HEX_32 = /^[0-9a-f]{32}$/i;
const ALL_ZEROS = /^0+$/;

const SPAN_KIND_SERVER = 2;
const SPAN_KIND_CLIENT = 3;
const SPAN_KIND_CONSUMER = 5;
const STATUS_CODE_ERROR = 2;

const DB_SYSTEM_MAP: Readonly<Record<string, string>> = {
  postgresql: 'pg',
  postgres: 'pg',
  mysql: 'mysql2',
  mariadb: 'mysql2',
  mssql: 'mssql',
  'microsoft.sql_server': 'mssql',
  sqlserver: 'mssql',
  mongodb: 'mongodb',
};

const SEVERITY_TEXT_MAP: Readonly<Record<string, LogLevel>> = {
  TRACE: 'verbose',
  VERBOSE: 'verbose',
  DEBUG: 'debug',
  INFO: 'log',
  INFORMATION: 'log',
  LOG: 'log',
  WARN: 'warn',
  WARNING: 'warn',
  ERROR: 'error',
  ERR: 'error',
  FATAL: 'fatal',
  CRITICAL: 'fatal',
};

interface OtlpKeyValue {
  key?: unknown;
  value?: unknown;
}

interface OtlpEvent {
  name?: unknown;
  attributes?: unknown;
}

interface OtlpSpan {
  traceId?: unknown;
  spanId?: unknown;
  parentSpanId?: unknown;
  name?: unknown;
  kind?: unknown;
  startTimeUnixNano?: unknown;
  endTimeUnixNano?: unknown;
  attributes?: unknown;
  events?: unknown;
  status?: {
    code?: unknown;
    message?: unknown;
  };
}

interface NormalizedSpan {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  name: string;
  kind: number;
  startMs: number;
  endMs: number;
  scopeName: string | null;
  attrs: Record<string, unknown>;
  events: OtlpEvent[];
  statusCode: number;
  statusMessage: string | null;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function attrString(
  attrs: Record<string, unknown>,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const value = attrs[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

function attrNumber(
  attrs: Record<string, unknown>,
  ...keys: string[]
): number | null {
  for (const key of keys) {
    const parsed = asFiniteNumber(attrs[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}

/** Extracts a JS value from an OTLP AnyValue object. */
export function parseOtlpAnyValue(value: unknown): unknown {
  if (!isRecord(value)) return undefined;
  if (typeof value.stringValue === 'string') return value.stringValue;
  if (typeof value.boolValue === 'boolean') return value.boolValue;
  if (value.intValue !== undefined && value.intValue !== null) {
    const parsed = asFiniteNumber(value.intValue);
    return parsed !== null ? parsed : String(value.intValue);
  }
  if (value.doubleValue !== undefined && value.doubleValue !== null) {
    const parsed = asFiniteNumber(value.doubleValue);
    return parsed ?? undefined;
  }
  if (isRecord(value.arrayValue) && Array.isArray(value.arrayValue.values)) {
    return value.arrayValue.values
      .map(parseOtlpAnyValue)
      .filter((item) => item !== undefined);
  }
  if (isRecord(value.kvlistValue) && Array.isArray(value.kvlistValue.values)) {
    return parseOtlpAttributes(value.kvlistValue.values);
  }
  if (typeof value.bytesValue === 'string') return value.bytesValue;
  return undefined;
}

/** Converts an OTLP KeyValue[] attribute list into a plain key-value record. */
export function parseOtlpAttributes(attrs: unknown): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!Array.isArray(attrs)) return result;
  for (const entry of attrs as OtlpKeyValue[]) {
    if (!isRecord(entry) || typeof entry.key !== 'string' || !entry.key) {
      continue;
    }
    const decoded = parseOtlpAnyValue(entry.value);
    if (decoded !== undefined) result[entry.key] = decoded;
  }
  return result;
}

/** Keeps primitive attribute values (`string | number | boolean`) compatible with WireTags. */
export function toWireTags(record: Record<string, unknown>): Tags | undefined {
  const tags: Tags = {};
  let count = 0;
  for (const [key, value] of Object.entries(record)) {
    if (
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value)) ||
      typeof value === 'boolean'
    ) {
      tags[key] = value as Primitive;
      count++;
    }
  }
  return count > 0 ? tags : undefined;
}

/** Normalizes a 32-char OTLP hex trace ID to lowercase hyphenated UUID format. */
export function formatOtlpTraceId(raw: unknown): string | null {
  const trimmed = asNonEmptyString(raw)?.trim();
  if (!trimmed || ALL_ZEROS.test(trimmed)) return null;
  if (COMPACT_HEX_32.test(trimmed)) {
    const lower = trimmed.toLowerCase();
    return `${lower.slice(0, 8)}-${lower.slice(8, 12)}-${lower.slice(12, 16)}-${lower.slice(16, 20)}-${lower.slice(20)}`;
  }
  return trimmed.toLowerCase();
}

/** Normalizes an OTLP span ID, returning null when missing or all zeros. */
export function formatOtlpSpanId(raw: unknown): string | null {
  const trimmed = asNonEmptyString(raw)?.trim();
  if (!trimmed || ALL_ZEROS.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/** Converts an OTLP nanosecond Unix timestamp (string or number) to epoch milliseconds. */
export function nanoToMs(nano: unknown): number | null {
  if (typeof nano === 'number') {
    if (!Number.isFinite(nano) || nano < 0) return null;
    return Math.floor(nano / 1_000_000);
  }
  if (typeof nano === 'string') {
    const trimmed = nano.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    try {
      const ms = Number(BigInt(trimmed) / 1_000_000n);
      return Number.isFinite(ms) ? ms : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Resolves collector `serviceId` from OTLP resource attributes and optional instance/host id. */
export function resolveServiceId(
  resourceAttrs: Record<string, unknown>,
  fallbackName?: string,
): string {
  const baseName =
    attrString(resourceAttrs, 'service.name') ??
    asNonEmptyString(fallbackName) ??
    'otlp-service';
  const instanceId = attrString(
    resourceAttrs,
    'service.instance.id',
    'host.name',
  );
  const full =
    instanceId && !baseName.includes('@')
      ? `${baseName}@${instanceId}`
      : baseName;
  return full.slice(0, MAX_SERVICE_ID_LENGTH);
}

/** Extracts optional bounded `service.version` from OTLP resource attributes. */
export function resolveServiceVersion(
  resourceAttrs: Record<string, unknown>,
): string | undefined {
  const version = attrString(resourceAttrs, 'service.version');
  return version ? version.slice(0, MAX_SERVICE_VERSION_LENGTH) : undefined;
}

function parseUrlParts(rawUrl: string | null): {
  pathname: string | null;
  pathWithQuery: string | null;
  host: string | null;
  scheme: string | null;
} {
  if (!rawUrl) {
    return { pathname: null, pathWithQuery: null, host: null, scheme: null };
  }
  try {
    const parsed = new URL(rawUrl);
    return {
      pathname: parsed.pathname || '/',
      pathWithQuery: `${parsed.pathname || '/'}${parsed.search}`,
      host: parsed.host || null,
      scheme: parsed.protocol.replace(/:$/, '') || null,
    };
  } catch {
    const qIndex = rawUrl.indexOf('?');
    return {
      pathname: qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex),
      pathWithQuery: rawUrl,
      host: null,
      scheme: null,
    };
  }
}

function resolveOutboundHost(attrs: Record<string, unknown>): string | null {
  const address = attrString(
    attrs,
    'server.address',
    'net.peer.name',
    'peer.service',
  );
  if (address) {
    const port = attrNumber(attrs, 'server.port', 'net.peer.port');
    if (port !== null && port !== 80 && port !== 443) {
      return `${address}:${Math.trunc(port)}`;
    }
    return address;
  }
  const urlFull = attrString(attrs, 'url.full', 'http.url');
  return parseUrlParts(urlFull).host;
}

function extractSqlOperation(attrs: Record<string, unknown>): string | null {
  const explicit = attrString(attrs, 'db.operation.name', 'db.operation');
  if (explicit) return explicit;
  const statement = attrString(attrs, 'db.query.text', 'db.statement');
  if (!statement) return null;
  const keyword = /^\s*([a-zA-Z]+)/.exec(statement)?.[1];
  return keyword ? keyword.toUpperCase() : null;
}

function resolveSpanClassAndMethod(span: NormalizedSpan): {
  className: string;
  methodName: string;
} {
  const dbSystem = attrString(span.attrs, 'db.system.name', 'db.system');
  if (dbSystem) {
    const normalized = dbSystem.toLowerCase();
    return {
      className: DB_SYSTEM_MAP[normalized] ?? normalized,
      methodName: extractSqlOperation(span.attrs) ?? span.name,
    };
  }

  const httpMethod = attrString(
    span.attrs,
    'http.request.method',
    'http.method',
  );
  const httpUrl = attrString(span.attrs, 'url.full', 'http.url');
  if (span.kind === SPAN_KIND_CLIENT && (httpMethod || httpUrl)) {
    const host = resolveOutboundHost(span.attrs) ?? '';
    const verb = (httpMethod ?? 'HTTP').toUpperCase();
    return {
      className: 'http',
      methodName: host ? `${verb} ${host}` : verb,
    };
  }

  return {
    className:
      attrString(span.attrs, 'code.namespace') ?? span.scopeName ?? 'otel',
    methodName: attrString(span.attrs, 'code.function') ?? span.name,
  };
}

function extractSpanError(span: NormalizedSpan): WireError | undefined {
  for (const event of span.events) {
    if (!isRecord(event) || event.name !== 'exception') continue;
    const eventAttrs = parseOtlpAttributes(event.attributes);
    const cls = attrString(eventAttrs, 'exception.type');
    const message = attrString(eventAttrs, 'exception.message') ?? span.name;
    const stack = attrString(eventAttrs, 'exception.stacktrace');
    return {
      ...(cls ? { cls } : {}),
      message,
      ...(stack ? { stack } : {}),
      tags: toWireTags(eventAttrs),
    };
  }
  if (span.statusCode === STATUS_CODE_ERROR) {
    return {
      cls: 'Error',
      message: span.statusMessage ?? span.name,
    };
  }
  return undefined;
}

function normalizeSpan(
  raw: unknown,
  scopeName: string | null,
  fallbackNowMs: number,
): NormalizedSpan | null {
  if (!isRecord(raw)) return null;
  const traceId = formatOtlpTraceId(raw.traceId);
  const spanId = formatOtlpSpanId(raw.spanId);
  if (!traceId || !spanId) return null;

  const startMs = nanoToMs(raw.startTimeUnixNano) ?? fallbackNowMs;
  const endMs = nanoToMs(raw.endTimeUnixNano) ?? startMs;
  const status = isRecord(raw.status) ? raw.status : undefined;
  const attrs = parseOtlpAttributes(raw.attributes);

  return {
    traceId,
    spanId,
    parentSpanId: formatOtlpSpanId(raw.parentSpanId),
    name: asNonEmptyString(raw.name) ?? 'span',
    kind: typeof raw.kind === 'number' ? raw.kind : 0,
    startMs,
    endMs: Math.max(startMs, endMs),
    scopeName,
    attrs,
    events: Array.isArray(raw.events) ? (raw.events as OtlpEvent[]) : [],
    statusCode: typeof status?.code === 'number' ? status.code : 0,
    statusMessage: asNonEmptyString(status?.message),
  };
}

function toWireTraceNode(
  span: NormalizedSpan,
  childrenByParent: Map<string, NormalizedSpan[]>,
  rootStartMs: number,
  visited: Set<string>,
): WireTraceNode | null {
  if (visited.has(span.spanId)) return null;
  visited.add(span.spanId);

  const { className, methodName } = resolveSpanClassAndMethod(span);
  const children: WireTraceNode[] = [];
  for (const child of childrenByParent.get(span.spanId) ?? []) {
    const mapped = toWireTraceNode(
      child,
      childrenByParent,
      rootStartMs,
      visited,
    );
    if (mapped) children.push(mapped);
  }

  return {
    s: span.spanId,
    n: span.name,
    o: 'auto',
    c: className,
    m: methodName,
    d: Math.max(0, span.endMs - span.startMs),
    so: Math.max(0, span.startMs - rootStartMs),
    t: toWireTags(span.attrs),
    e: extractSpanError(span),
    ch: children,
  };
}

function isJobRootSpan(span: NormalizedSpan): boolean {
  const hasHttpServerAttrs =
    span.kind === SPAN_KIND_SERVER &&
    (attrString(
      span.attrs,
      'http.request.method',
      'http.method',
      'http.route',
      'url.path',
      'http.target',
    ) !== null ||
      attrNumber(
        span.attrs,
        'http.response.status_code',
        'http.status_code',
      ) !== null);
  if (hasHttpServerAttrs) return false;
  if (span.kind === SPAN_KIND_CONSUMER) return true;
  return (
    attrString(span.attrs, 'messaging.system', 'messaging.destination.name') !==
    null
  );
}

function resolveRequestProtocol(span: NormalizedSpan): Protocol | string {
  const rpcSystem = attrString(span.attrs, 'rpc.system');
  if (rpcSystem === 'grpc') return 'grpc';
  if (rpcSystem) return 'rpc';
  if (attrString(span.attrs, 'graphql.operation.type')) return 'graphql';
  const scheme = attrString(span.attrs, 'url.scheme', 'http.scheme');
  if (scheme === 'ws' || scheme === 'wss') return 'ws';
  if (
    span.kind === SPAN_KIND_SERVER ||
    attrString(
      span.attrs,
      'http.request.method',
      'http.method',
      'http.route',
      'url.path',
      'http.target',
      'url.full',
      'http.url',
    ) !== null
  ) {
    return 'http';
  }
  return 'internal';
}

function resolveRequestMeta(span: NormalizedSpan): {
  operationId: string;
  method?: string;
  statusCode?: number;
  originalUrl?: string;
} {
  const method = attrString(span.attrs, 'http.request.method', 'http.method');
  const statusCodeRaw = attrNumber(
    span.attrs,
    'http.response.status_code',
    'http.status_code',
  );
  const statusCode =
    statusCodeRaw !== null ? Math.trunc(statusCodeRaw) : undefined;

  const urlPath = attrString(span.attrs, 'url.path');
  const urlQuery = attrString(span.attrs, 'url.query');
  const legacyTarget = attrString(span.attrs, 'http.target');
  const fullUrl = attrString(span.attrs, 'url.full', 'http.url');
  const targetParts = parseUrlParts(legacyTarget ?? fullUrl);

  const originalUrl = urlPath
    ? urlQuery
      ? `${urlPath}?${urlQuery}`
      : urlPath
    : (targetParts.pathWithQuery ?? undefined);

  const route = attrString(span.attrs, 'http.route');
  const rpcMethod = attrString(span.attrs, 'rpc.method');
  const rpcService = attrString(span.attrs, 'rpc.service');
  const rpcOp =
    rpcService && rpcMethod ? `${rpcService}/${rpcMethod}` : rpcMethod;

  const operationId =
    route ?? urlPath ?? targetParts.pathname ?? rpcOp ?? span.name;

  return {
    operationId,
    method: method ? method.toUpperCase() : undefined,
    statusCode,
    originalUrl,
  };
}

function buildRootError(
  span: NormalizedSpan,
  method: string | undefined,
  operationId: string,
  statusCode: number | undefined,
): WireError | undefined {
  const direct = extractSpanError(span);
  if (direct) return direct;
  if (statusCode !== undefined && statusCode >= 500) {
    return {
      cls: `HTTP ${statusCode}`,
      message: `${method ?? 'HTTP'} ${operationId} returned ${statusCode}`,
    };
  }
  return undefined;
}

function mapTraceGroupToSnapshots(
  spans: NormalizedSpan[],
  requests: WireRequestSnapshot[],
  jobs: WireJobSnapshot[],
): void {
  const byId = new Map<string, NormalizedSpan>();
  for (const span of spans) byId.set(span.spanId, span);

  const childrenByParent = new Map<string, NormalizedSpan[]>();
  const roots: NormalizedSpan[] = [];

  for (const span of spans) {
    if (
      span.parentSpanId &&
      span.parentSpanId !== span.spanId &&
      byId.has(span.parentSpanId)
    ) {
      const siblings = childrenByParent.get(span.parentSpanId) ?? [];
      siblings.push(span);
      childrenByParent.set(span.parentSpanId, siblings);
    } else {
      roots.push(span);
    }
  }

  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.startMs - b.startMs);
  }
  roots.sort((a, b) => a.startMs - b.startMs);

  for (const root of roots) {
    const visited = new Set<string>([root.spanId]);
    const traceNodes: WireTraceNode[] = [];
    for (const child of childrenByParent.get(root.spanId) ?? []) {
      const mapped = toWireTraceNode(
        child,
        childrenByParent,
        root.startMs,
        visited,
      );
      if (mapped) traceNodes.push(mapped);
    }
    const durationMs = Math.max(0, root.endMs - root.startMs);
    const tags = toWireTags(root.attrs);

    if (isJobRootSpan(root)) {
      const error = extractSpanError(root);
      const queueName =
        attrString(
          root.attrs,
          'messaging.destination.name',
          'messaging.destination',
          'messaging.system',
        ) ?? 'queue';
      const jobName =
        attrString(
          root.attrs,
          'messaging.operation.name',
          'messaging.operation',
        ) ?? root.name;
      jobs.push({
        i: attrString(root.attrs, 'messaging.message.id') ?? root.spanId,
        ti: root.traceId,
        q: queueName,
        n: jobName,
        s: error ? 'failed' : 'completed',
        c: new Date(root.startMs).toISOString(),
        d: durationMs,
        tg: tags,
        e: error,
        t: traceNodes,
      });
      continue;
    }

    const meta = resolveRequestMeta(root);
    const error = buildRootError(
      root,
      meta.method,
      meta.operationId,
      meta.statusCode,
    );
    requests.push({
      ct: new Date(root.startMs).toISOString(),
      ti: root.traceId,
      d: durationMs,
      p: resolveRequestProtocol(root),
      op: meta.operationId,
      u: attrString(root.attrs, 'enduser.id', 'user.id') ?? undefined,
      tg: tags,
      e: error,
      a: {
        m: meta.method,
        sc: meta.statusCode,
        ou: meta.originalUrl,
      },
      t: traceNodes,
    });
  }
}

/**
 * Converts an OTLP/HTTP JSON `ExportTraceServiceRequest` body into collector
 * `WireTelemetryBatch[]` entries (one batch per `resourceSpans` item).
 */
export function mapOtlpTracesToBatches(
  body: unknown,
  fallbackServiceName?: string,
  nowMs: number = Date.now(),
): WireTelemetryBatch[] {
  if (!isRecord(body) || !Array.isArray(body.resourceSpans)) return [];

  const batches: WireTelemetryBatch[] = [];
  for (const resourceSpan of body.resourceSpans) {
    if (!isRecord(resourceSpan)) continue;
    const resourceAttrs = isRecord(resourceSpan.resource)
      ? parseOtlpAttributes(resourceSpan.resource.attributes)
      : {};
    const serviceId = resolveServiceId(resourceAttrs, fallbackServiceName);
    const serviceVersion = resolveServiceVersion(resourceAttrs);

    const byTraceId = new Map<string, NormalizedSpan[]>();
    const scopeSpans = Array.isArray(resourceSpan.scopeSpans)
      ? resourceSpan.scopeSpans
      : [];

    for (const scopeSpan of scopeSpans) {
      if (!isRecord(scopeSpan)) continue;
      const scopeName = isRecord(scopeSpan.scope)
        ? asNonEmptyString(scopeSpan.scope.name)
        : null;
      const rawSpans = Array.isArray(scopeSpan.spans) ? scopeSpan.spans : [];
      for (const rawSpan of rawSpans as OtlpSpan[]) {
        const span = normalizeSpan(rawSpan, scopeName, nowMs);
        if (!span) continue;
        const list = byTraceId.get(span.traceId) ?? [];
        list.push(span);
        byTraceId.set(span.traceId, list);
      }
    }

    const snapshots: WireRequestSnapshot[] = [];
    const jobs: WireJobSnapshot[] = [];
    for (const spans of byTraceId.values()) {
      mapTraceGroupToSnapshots(spans, snapshots, jobs);
    }

    if (snapshots.length === 0 && jobs.length === 0) continue;
    batches.push({
      serviceId,
      serviceVersion,
      snapshots,
      jobs,
    });
  }

  return batches;
}

function mapOtlpLogSeverity(
  severityNumber: unknown,
  severityText: unknown,
): LogLevel | undefined {
  if (typeof severityNumber === 'number' && Number.isFinite(severityNumber)) {
    if (severityNumber >= 1 && severityNumber <= 4) return 'verbose';
    if (severityNumber >= 5 && severityNumber <= 8) return 'debug';
    if (severityNumber >= 9 && severityNumber <= 12) return 'log';
    if (severityNumber >= 13 && severityNumber <= 16) return 'warn';
    if (severityNumber >= 17 && severityNumber <= 20) return 'error';
    if (severityNumber >= 21 && severityNumber <= 24) return 'fatal';
  }
  const text = asNonEmptyString(severityText)?.trim().toUpperCase();
  return text ? SEVERITY_TEXT_MAP[text] : undefined;
}

function formatOtlpLogBody(body: unknown): string {
  const decoded = parseOtlpAnyValue(body);
  if (decoded === undefined || decoded === null) return '';
  if (typeof decoded === 'string') return decoded;
  if (typeof decoded === 'number' || typeof decoded === 'boolean') {
    return String(decoded);
  }
  try {
    return JSON.stringify(decoded);
  } catch {
    return '';
  }
}

/**
 * Converts an OTLP/HTTP JSON `ExportLogsServiceRequest` body into collector
 * `WireTelemetryBatch[]` entries (one batch per `resourceLogs` item).
 */
export function mapOtlpLogsToBatches(
  body: unknown,
  fallbackServiceName?: string,
  nowMs: number = Date.now(),
): WireTelemetryBatch[] {
  if (!isRecord(body) || !Array.isArray(body.resourceLogs)) return [];

  const batches: WireTelemetryBatch[] = [];
  for (const resourceLog of body.resourceLogs) {
    if (!isRecord(resourceLog)) continue;
    const resourceAttrs = isRecord(resourceLog.resource)
      ? parseOtlpAttributes(resourceLog.resource.attributes)
      : {};
    const serviceId = resolveServiceId(resourceAttrs, fallbackServiceName);
    const serviceVersion = resolveServiceVersion(resourceAttrs);

    const logs: WireLogEntry[] = [];
    const scopeLogs = Array.isArray(resourceLog.scopeLogs)
      ? resourceLog.scopeLogs
      : [];

    for (const scopeLog of scopeLogs) {
      if (!isRecord(scopeLog)) continue;
      const scopeName = isRecord(scopeLog.scope)
        ? asNonEmptyString(scopeLog.scope.name)
        : null;
      const logRecords = Array.isArray(scopeLog.logRecords)
        ? scopeLog.logRecords
        : [];

      for (const record of logRecords) {
        if (!isRecord(record)) continue;
        const attrs = parseOtlpAttributes(record.attributes);
        const text = formatOtlpLogBody(record.body);
        if (!text && Object.keys(attrs).length === 0) continue;

        const timestamp =
          nanoToMs(record.timeUnixNano) ??
          nanoToMs(record.observedTimeUnixNano) ??
          nowMs;
        const context =
          attrString(attrs, 'logger.name', 'code.namespace') ?? scopeName;
        const traceId = formatOtlpTraceId(record.traceId);
        const spanId = formatOtlpSpanId(record.spanId);
        const level = mapOtlpLogSeverity(
          record.severityNumber,
          record.severityText,
        );

        logs.push({
          timestamp,
          text,
          ...(traceId ? { traceId } : {}),
          ...(spanId ? { spanId } : {}),
          ...(level ? { level } : {}),
          ...(context ? { context } : {}),
          ...(Object.keys(attrs).length > 0 ? { attributes: attrs } : {}),
        });
      }
    }

    if (logs.length === 0) continue;
    batches.push({
      serviceId,
      serviceVersion,
      logs,
    });
  }

  return batches;
}
