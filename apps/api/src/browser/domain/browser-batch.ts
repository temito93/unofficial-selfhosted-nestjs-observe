import { createHash } from 'node:crypto';

/**
 * The beacon of @nestjs/observe-browser 0.1.2 (`POST /browser/v1/:publicKey`, a JSON
 * text body of at most 64 KB), read from an allowlist. A browser is not a trusted
 * client: whatever a page or a script on it puts in a beacon arrives here. So, as
 * with the backend agent's batches in the products, the stored records are built
 * from scratch. A field is kept only when it is named below and its value passes
 * the check beside it; anything else is dropped, not repaired:
 *
 * - kept: route templates (ids folded, no query), navigation type, Web Vitals and
 *   timings, a request's method, host, path template, status, span and trace ids,
 *   an error's class, its stack frames (function, script path, line, column), the
 *   classes of its causes, release, environment, browser family/OS/device class;
 * - dropped: page URLs and referrers, user ids, the raw user agent, error messages
 *   (an error code such as `PAYMENT_DECLINED` is the only message kept), stacks as
 *   text, tags, breadcrumbs, `extra`, attribution (elements), assets, custom spans
 *   and crash entries.
 */

export const MAX_BEACON_BYTES = 64 * 1024;
export const WITHHELD_MESSAGE = 'Error details withheld';

const MAX_VIEWS = 20;
const MAX_ERRORS = 20;
const MAX_REQUESTS_PER_VIEW = 100;
const MAX_FRAMES = 30;
const MAX_CAUSES = 3;
/** Beacons are sent within minutes; older or future timestamps are clock errors. */
const MAX_SKEW_MS = 24 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_TRACE = /^(?!0{32})[0-9a-f]{32}$/;
const HEX_SPAN = /^(?!0{16})[0-9a-f]{16}$/;
const SESSION = /^[A-Za-z0-9_-]{1,64}$/;
const RELEASE = /^[\w.@+:/-]{1,64}$/;
const ENVIRONMENT = /^[\w.-]{1,32}$/;
const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;
const CLASS_NAME = /^[A-Za-z_$][\w$.]{0,127}$/;
const FUNCTION_NAME = /^[\w$.<>[\] ]{1,200}$/;
const HOST = /^[a-z0-9.-]{1,253}(?::\d{1,5})?$/i;
const METHODS = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
]);
const NAVIGATIONS = new Set(['load', 'push', 'replace', 'back', 'reload']);
const BROWSERS = new Set([
  'Edge',
  'Opera',
  'Samsung Internet',
  'Firefox',
  'Chrome',
  'Safari',
  'Other',
]);
const SYSTEMS = new Set([
  'iOS',
  'Android',
  'Windows',
  'ChromeOS',
  'macOS',
  'Linux',
  'Other',
]);
const DEVICES = new Set(['mobile', 'tablet', 'desktop']);
const ID_SEGMENT =
  /^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{16,}|[A-Za-z0-9_-]{24,})$/i;

export interface BrowserContext {
  sessionId: string;
  release: string | null;
  environment: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
}

export interface BrowserRequestRecord {
  viewId: string;
  spanId: string;
  /** The trace the request went out under, as a UUID (the view's, or an OTel span's). */
  traceId: string;
  startedAt: Date;
  route: string;
  /** `GET /api/v2/intents/:id`. */
  name: string;
  method: string | null;
  host: string | null;
  statusCode: number | null;
  durationMs: number;
  propagated: boolean;
}

export interface BrowserViewRecord {
  id: string;
  startedAt: Date;
  route: string;
  navigation: string;
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  fcpMs: number | null;
  ttfbMs: number | null;
  loadMs: number | null;
  busyMs: number | null;
  errorCount: number;
  requests: BrowserRequestRecord[];
}

export interface BrowserFrame {
  fn: string;
  /** Script path, no origin or query: `/assets/index-4f2a.js`. */
  path: string;
  line: number;
  column: number;
}

export interface BrowserErrorRecord {
  viewId: string | null;
  occurredAt: Date;
  route: string | null;
  className: string;
  message: string;
  handled: boolean;
  frames: BrowserFrame[];
  causes: string[];
  fingerprint: string;
}

export interface BrowserBatch {
  context: BrowserContext;
  views: BrowserViewRecord[];
  errors: BrowserErrorRecord[];
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, pattern: RegExp): string | null =>
  typeof value === 'string' && pattern.test(value) ? value : null;
const finiteIn = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(value, max)
    : null;
const intIn = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? Math.min(value, max)
    : null;

/** UUID form of a 32-hex trace id. */
export const hexToUuid = (hex: string): string =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

function timestamp(value: unknown, now: number): Date | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || Math.abs(ms - now) > MAX_SKEW_MS) return null;
  return new Date(ms);
}

/**
 * A route as a template: no query or fragment, id-like segments folded to `:id`,
 * anything else unusual to `:param`; template params (`:orderId`) are kept.
 */
export function sanitizeRoute(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 512) return null;
  const path = value.split(/[?#]/, 1)[0] ?? '';
  if (!path.startsWith('/')) return null;
  const route = path
    .split('/')
    .slice(0, 32)
    .map((segment) => {
      if (segment === '' || /^:[A-Za-z_]\w{0,63}\??$/.test(segment))
        return segment;
      if (ID_SEGMENT.test(segment)) return ':id';
      return /^[A-Za-z0-9._~-]{1,64}$/.test(segment) ? segment : ':param';
    })
    .join('/');
  return route.slice(0, 255);
}

/** `GET /api/orders/:id` with the path folded like a route; else null. */
function requestName(value: unknown, method: string | null): string | null {
  if (typeof value !== 'string' || value.length > 600) return null;
  const space = value.indexOf(' ');
  const verb = space === -1 ? method : value.slice(0, space);
  const target = space === -1 ? value : value.slice(space + 1);
  if (!verb || !METHODS.has(verb)) return null;
  let path = target;
  if (/^https?:\/\//i.test(target)) {
    try {
      path = new URL(target).pathname;
    } catch {
      return null;
    }
  }
  const route = sanitizeRoute(path);
  return route ? `${verb} ${route}` : null;
}

/** A script URL as its path: no origin, credentials, query or fragment. */
function scriptPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 2048) return null;
  let path = value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      path = url.pathname;
    } catch {
      return null;
    }
  }
  path = path.split(/[?#]/, 1)[0] ?? '';
  if (!path.startsWith('/')) return null;
  return /^[\w@./~-]{1,512}$/.test(path) ? path : null;
}

function context(head: Json): BrowserContext | null {
  const sessionId = text(head.sid, SESSION);
  if (head.v !== 1 || !sessionId) return null;
  const ua = isRecord(head.ua) ? head.ua : {};
  const pick = (value: unknown, allowed: Set<string>) =>
    typeof value === 'string' && allowed.has(value) ? value : null;
  return {
    sessionId,
    release: text(head.rel, RELEASE),
    environment: text(head.env, ENVIRONMENT),
    browser: pick(ua.b, BROWSERS),
    os: pick(ua.os, SYSTEMS),
    device: pick(ua.dc, DEVICES),
  };
}

function request(
  raw: unknown,
  view: { id: string; traceId: string; startedAt: Date; route: string },
): BrowserRequestRecord | null {
  // Clicks and long frames (`k`) name elements and scripts: left out.
  if (!isRecord(raw) || raw.k !== undefined) return null;
  const spanId = text(raw.s, HEX_SPAN);
  const method = typeof raw.m === 'string' && METHODS.has(raw.m) ? raw.m : null;
  const name = requestName(raw.n, method);
  const durationMs = finiteIn(raw.d, 3_600_000);
  if (!spanId || !name || durationMs === null) return null;
  const startOffset = finiteIn(raw.so, 86_400_000) ?? 0;
  const otelTrace = text(raw.tr, HEX_TRACE);
  return {
    viewId: view.id,
    spanId,
    traceId: otelTrace ? hexToUuid(otelTrace) : view.traceId,
    startedAt: new Date(view.startedAt.getTime() + startOffset),
    route: view.route,
    name,
    method: method ?? name.slice(0, name.indexOf(' ')),
    host: text(raw.h, HOST)?.toLowerCase() ?? null,
    statusCode: intIn(raw.sc, 999),
    durationMs,
    propagated: raw.p === 1,
  };
}

function view(raw: unknown, now: number): BrowserViewRecord | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id, UUID)?.toLowerCase();
  const route = sanitizeRoute(raw.rt);
  const navigation =
    typeof raw.nav === 'string' && NAVIGATIONS.has(raw.nav) ? raw.nav : null;
  const startedAt = timestamp(raw.at, now);
  if (!id || !route || !navigation || !startedAt) return null;
  const vitals = isRecord(raw.vit) ? raw.vit : {};
  const base = { id, traceId: id, startedAt, route };
  const requests: BrowserRequestRecord[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.t)
    ? raw.t.slice(0, MAX_REQUESTS_PER_VIEW)
    : []) {
    const record = request(item, base);
    if (record && !seen.has(record.spanId)) {
      seen.add(record.spanId);
      requests.push(record);
    }
  }
  return {
    id,
    startedAt,
    route,
    navigation,
    lcpMs: finiteIn(vitals.lcp, 600_000),
    inpMs: finiteIn(vitals.inp, 600_000),
    cls: finiteIn(vitals.cls, 100),
    fcpMs: finiteIn(vitals.fcp, 600_000),
    ttfbMs: finiteIn(vitals.ttfb, 600_000),
    loadMs: finiteIn(raw.ld, 3_600_000),
    busyMs: finiteIn(raw.fm, 86_400_000),
    errorCount: intIn(raw.ec, 10_000) ?? 0,
    requests,
  };
}

function frames(raw: unknown): BrowserFrame[] {
  const out: BrowserFrame[] = [];
  for (const item of Array.isArray(raw) ? raw.slice(0, MAX_FRAMES) : []) {
    if (!isRecord(item)) continue;
    const path = scriptPath(item.u);
    const line = intIn(item.l, 10_000_000);
    const column = intIn(item.c, 10_000_000);
    if (!path || !line || column === null) continue;
    out.push({
      fn: text(item.fn, FUNCTION_NAME) ?? '?',
      path,
      line,
      column,
    });
  }
  return out;
}

/**
 * Groups occurrences of one error across releases: its class and the functions on
 * top of its stack. Script paths and positions are left out, since bundle names
 * and minified positions change with every build.
 */
export function browserFingerprint(
  className: string,
  message: string,
  stack: BrowserFrame[],
): string {
  const top = stack
    .slice(0, 3)
    .map((frame) => frame.fn)
    .join('|');
  return createHash('sha256')
    .update(`${className}\n${message}\n${top}`)
    .digest('hex')
    .slice(0, 32);
}

function error(raw: unknown, now: number): BrowserErrorRecord | null {
  if (!isRecord(raw)) return null;
  const occurredAt = timestamp(raw.at, now);
  if (!occurredAt || typeof raw.h !== 'boolean') return null;
  const className = text(raw.cls, CLASS_NAME) ?? 'Error';
  const message = text(raw.msg, ERROR_CODE) ?? WITHHELD_MESSAGE;
  const stack = frames(raw.fr);
  const causes: string[] = [];
  for (const cause of Array.isArray(raw.cz) ? raw.cz.slice(0, MAX_CAUSES) : [])
    if (isRecord(cause)) causes.push(text(cause.cls, CLASS_NAME) ?? 'Error');
  return {
    viewId: text(raw.vid, UUID)?.toLowerCase() ?? null,
    occurredAt,
    route: sanitizeRoute(raw.rt),
    className,
    message,
    handled: raw.h,
    frames: stack,
    causes,
    fingerprint: browserFingerprint(className, message, stack),
  };
}

/**
 * Parses and rebuilds a beacon body. Null when it is not a browser SDK v1 batch
 * (bad JSON, wrong version, no session); a batch with nothing worth keeping is
 * returned empty.
 */
export function sanitizeBrowserBatch(
  body: unknown,
  now = Date.now(),
): BrowserBatch | null {
  let raw: unknown = body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body) > MAX_BEACON_BYTES) return null;
    try {
      raw = JSON.parse(body);
    } catch {
      return null;
    }
  }
  if (!isRecord(raw)) return null;
  const head = context(raw);
  if (!head) return null;
  const views: BrowserViewRecord[] = [];
  for (const item of Array.isArray(raw.views)
    ? raw.views.slice(0, MAX_VIEWS)
    : []) {
    const record = view(item, now);
    if (record) views.push(record);
  }
  const errors: BrowserErrorRecord[] = [];
  for (const item of Array.isArray(raw.errors)
    ? raw.errors.slice(0, MAX_ERRORS)
    : []) {
    const record = error(item, now);
    if (record) errors.push(record);
  }
  return { context: head, views, errors };
}
