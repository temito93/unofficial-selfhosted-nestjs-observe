import type {
  WireCodeFrame,
  WireError,
  WireJobSnapshot,
  WireRequestSnapshot,
  WireTelemetryBatch,
  WireTraceNode,
} from './wire.js';

/*
 * Bounds on the source context (`codeFrames`) the agent attaches to an error. The
 * first three are the agent's own hard limits in @nestjs/observe 0.3.20
 * (`MAX_FRAMES`, `MAX_LINES_OF_CONTEXT` either side, `MAX_FRAME_LINE_LENGTH`), so a
 * stock agent is never cut; the others bound what a modified agent could send.
 */
export const MAX_CODE_FRAMES = 20;
export const MAX_CODE_FRAME_CONTEXT_LINES = 50;
export const MAX_CODE_FRAME_LINES = 2 * MAX_CODE_FRAME_CONTEXT_LINES + 1;
export const MAX_CODE_FRAME_PATH_LENGTH = 1024;
/** Longer source lines are cut and end with `CODE_LINE_CUT`. */
export const MAX_CODE_LINE_LENGTH = 500;
export const CODE_LINE_CUT = ' …';
/** Characters of source kept per error, across its frames; later frames are dropped. */
export const MAX_CODE_FRAMES_CHARS = 32_768;

const PEM_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;
const PEM_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/;
const MASK = '[REDACTED]';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isLineNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

/**
 * A line that is nothing but a long base64 run (optionally quoted, with a trailing
 * comma, `+` or `\\n`) of at least 60 characters: the body of a key or certificate, whose markers may lie
 * outside the lines the agent sent.
 */
const BASE64_BODY =
  /^\s*[+'"`]?\s*([A-Za-z0-9+/]{60,}={0,2})(?:\\n)?\s*['"`]?\s*[,+;]?\s*$/;

/** PEM bodies are 64-character lines mixing digits and both cases; identifiers are not. */
function isBase64Body(line: string): boolean {
  const run = BASE64_BODY.exec(line)?.[1];
  return (
    run !== undefined &&
    /[0-9]/.test(run) &&
    /[a-z]/.test(run) &&
    /[A-Z]/.test(run)
  );
}

/**
 * Masks private key material across source lines, keeping the line count so
 * numbering and the highlighted line stay right (`redactSecrets` scans one line at
 * a time and would only catch the `BEGIN` line):
 * - a `BEGIN ... PRIVATE KEY` block, through its `END` line or the last line;
 * - an `END` line without its `BEGIN` (cut off above): every line up to it;
 * - any line that is only a long base64 run, wherever its markers are.
 * Runs on the lines exactly as the agent sent them, before any trimming.
 */
export function maskPrivateKeyBlocks(lines: string[]): string[] {
  const masked = [...lines];
  let changed = false;
  let blockStart: number | null = null;
  let maskedUpTo = -1;
  const mask = (from: number, to: number) => {
    for (let i = from; i <= to; i++) masked[i] = MASK;
    maskedUpTo = Math.max(maskedUpTo, to);
    changed = true;
  };
  lines.forEach((line, i) => {
    const begins = PEM_BEGIN.test(line);
    const ends = PEM_END.test(line);
    if (blockStart === null && begins) {
      if (ends) mask(i, i);
      else blockStart = i;
    } else if (blockStart !== null) {
      if (ends) {
        mask(blockStart, i);
        blockStart = null;
      }
    } else if (ends) {
      mask(maskedUpTo + 1, i);
    } else if (isBase64Body(line)) {
      mask(i, i);
    }
  });
  if (blockStart !== null) mask(blockStart, lines.length - 1);
  return changed ? masked : lines;
}

function cutLine(line: string): string {
  return line.length > MAX_CODE_LINE_LENGTH
    ? line.slice(0, MAX_CODE_LINE_LENGTH - CODE_LINE_CUT.length) + CODE_LINE_CUT
    : line;
}

/** One frame, or null when it cannot be rendered truthfully. */
function sanitizeFrame(value: unknown): WireCodeFrame | null {
  if (!isRecord(value)) return null;
  const { file, line, firstLine, lines } = value;
  if (
    typeof file !== 'string' ||
    file.length === 0 ||
    file.length > MAX_CODE_FRAME_PATH_LENGTH ||
    !isLineNumber(line) ||
    !isLineNumber(firstLine) ||
    !Array.isArray(lines) ||
    lines.length === 0 ||
    !lines.every((item) => typeof item === 'string')
  )
    return null;
  const lastLine = firstLine + lines.length - 1;
  // The highlighted line must be one of the lines sent.
  if (line < firstLine || line > lastLine) return null;
  // Masked before trimming: a trim can cut a key's BEGIN line off and leave its
  // body without the marker that identifies it.
  const safe = maskPrivateKeyBlocks(lines as string[]);
  const from = Math.max(firstLine, line - MAX_CODE_FRAME_CONTEXT_LINES);
  const to = Math.min(lastLine, line + MAX_CODE_FRAME_CONTEXT_LINES);
  return {
    file,
    line,
    firstLine: from,
    lines: safe.slice(from - firstLine, to - firstLine + 1).map(cutLine),
  };
}

/**
 * Validates and bounds an error's `codeFrames`: malformed frames are skipped, extra
 * frames and context lines are dropped, long lines are cut, and multi-line private
 * keys are masked. Null when nothing usable is left (or nothing was sent), so a
 * payload without source context is stored exactly as before. Idempotent.
 */
export function sanitizeCodeFrames(value: unknown): WireCodeFrame[] | null {
  if (!Array.isArray(value)) return null;
  const frames: WireCodeFrame[] = [];
  let budget = MAX_CODE_FRAMES_CHARS;
  for (const item of value.slice(0, MAX_CODE_FRAMES * 4)) {
    if (frames.length === MAX_CODE_FRAMES) break;
    const frame = sanitizeFrame(item);
    if (!frame) continue;
    const size =
      frame.file.length +
      frame.lines.reduce((total, line) => total + line.length, 0);
    if (size > budget) break;
    budget -= size;
    frames.push(frame);
  }
  return frames.length > 0 ? frames : null;
}

/** The error with its `codeFrames` sanitized (or removed); other fields untouched. */
export function withSanitizedCodeFrames<T>(error: T): T {
  if (!isRecord(error) || !('codeFrames' in error)) return error;
  const { codeFrames, ...rest } = error as Record<string, unknown> & WireError;
  const sanitized = sanitizeCodeFrames(codeFrames);
  return (sanitized ? { ...rest, codeFrames: sanitized } : rest) as T;
}

function limitTrace(nodes: unknown): unknown {
  if (!Array.isArray(nodes)) return nodes;
  return nodes.map((node: unknown) => {
    if (!isRecord(node)) return node;
    const next: WireTraceNode = { ...(node as unknown as WireTraceNode) };
    if (isRecord(node.e))
      next.e = withSanitizedCodeFrames(node.e) as unknown as WireError;
    if (Array.isArray(node.ch))
      next.ch = limitTrace(node.ch) as WireTraceNode[];
    return next;
  });
}

function limitSnapshot<T extends WireRequestSnapshot | WireJobSnapshot>(
  snapshot: T,
): T {
  if (!isRecord(snapshot)) return snapshot;
  return {
    ...snapshot,
    ...(isRecord(snapshot.e) ? { e: withSanitizedCodeFrames(snapshot.e) } : {}),
    ...(Array.isArray(snapshot.t)
      ? { t: limitTrace(snapshot.t) as WireTraceNode[] }
      : {}),
  };
}

/**
 * Applies `sanitizeCodeFrames` to every error of a batch (executions and their
 * spans) without mutating it. Runs before `redactSecrets`, which then scrubs each
 * kept source line like any other string.
 */
export function limitCodeFrames(batch: WireTelemetryBatch): WireTelemetryBatch {
  return {
    ...batch,
    ...(Array.isArray(batch.snapshots)
      ? { snapshots: batch.snapshots.map(limitSnapshot) }
      : {}),
    ...(Array.isArray(batch.jobs)
      ? { jobs: batch.jobs.map(limitSnapshot) }
      : {}),
  };
}
