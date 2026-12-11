import type { WireCodeFrameDto } from '@/lib/api/generated/api';

/** One positioned frame of a V8 stack trace. */
export interface StackFrame {
  /** `UsersService.find`, `new Foo`, `Object.<anonymous>`; null for a bare location. */
  functionName: string | null;
  file: string;
  line: number;
  column: number;
}

/** A captured code frame with what its stack line adds (function and column). */
export interface CodeFrameView extends WireCodeFrameDto {
  functionName: string | null;
  column: number | null;
  /** Whether this frame is the top of the stack: the throw site itself. */
  isTopOfStack: boolean;
}

const FRAME_PREFIX = /^\s*at\s+/;
/** Longest frame line read; V8 never writes one close to this. */
const MAX_FRAME_LINE = 2048;

function normalizeFile(file: string): string {
  if (!file.startsWith('file://')) return file;
  try {
    return decodeURIComponent(new URL(file).pathname);
  } catch {
    return file;
  }
}

/** Reads `at fn (file:line:col)` and `at file:line:col`; undefined for anything else. */
export function parseStackLine(raw: string): StackFrame | undefined {
  if (raw.length > MAX_FRAME_LINE) return undefined;
  const prefix = FRAME_PREFIX.exec(raw);
  if (!prefix) return undefined;
  let rest = raw.slice(prefix[0].length).trim();
  let functionName: string | null = null;
  if (rest.endsWith(')')) {
    const open = rest.indexOf(' (');
    if (open === -1) return undefined;
    functionName = rest.slice(0, open).replace(/^async\s+/, '') || null;
    rest = rest.slice(open + 2, -1);
  }
  const columnAt = rest.lastIndexOf(':');
  const lineAt = rest.lastIndexOf(':', columnAt - 1);
  if (lineAt <= 0) return undefined;
  const line = rest.slice(lineAt + 1, columnAt);
  const column = rest.slice(columnAt + 1);
  if (!/^\d+$/.test(line) || !/^\d+$/.test(column)) return undefined;
  return {
    functionName,
    file: normalizeFile(rest.slice(0, lineAt)),
    line: Number(line),
    column: Number(column),
  };
}

/** The positioned frames of a stack, top first. */
export function parseStack(stack: string | null | undefined): StackFrame[] {
  if (!stack) return [];
  const frames: StackFrame[] = [];
  for (const raw of stack.split('\n', 200)) {
    const frame = parseStackLine(raw);
    if (frame) frames.push(frame);
  }
  return frames;
}

function isUsable(frame: unknown): frame is WireCodeFrameDto {
  if (typeof frame !== 'object' || frame === null) return false;
  const f = frame as Partial<WireCodeFrameDto>;
  return (
    typeof f.file === 'string' &&
    Number.isInteger(f.line) &&
    Number.isInteger(f.firstLine) &&
    Array.isArray(f.lines) &&
    f.lines.length > 0 &&
    f.line! >= f.firstLine! &&
    f.line! < f.firstLine! + f.lines.length
  );
}

/** Frames below the application: dependencies and Node internals. */
function isInApp(file: string): boolean {
  return !/[\\/]node_modules[\\/]|^node:|^internal[\\/]/.test(file);
}

/** Directories a build reads from or writes to; a module's path starts below them. */
const ROOT_DIRS = new Set(['src', 'dist', 'build', 'out', 'lib']);

/**
 * A module's path below its source or build root, without extension:
 * `orders/orders.service` for `/app/dist/orders/orders.service.js` and
 * `/app/src/orders/orders.service.ts`. Null when the path has no such root, so
 * nothing ties the compiled file to the source file.
 */
export function modulePath(file: string): string | null {
  const segments = file.split(/[\\/]/).filter(Boolean);
  let root = -1;
  for (let i = segments.length - 2; i >= 0; i--) {
    if (ROOT_DIRS.has(segments[i])) {
      root = i;
      break;
    }
  }
  if (root === -1) return null;
  const rest = segments.slice(root + 1);
  rest[rest.length - 1] = rest[rest.length - 1].replace(
    /\.(?:[cm]?[jt]s|[jt]sx)$/i,
    '',
  );
  return rest.join('/');
}

/**
 * Whether a compiled stack file and a source file are the same module: the same
 * path below their roots, or, for monorepo builds that nest the project under
 * `dist/apps/<name>/`, one path ending with the other on a directory boundary when
 * the shorter has a directory of its own (a bare `service` is too common to tell).
 */
function sameModule(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.includes('/') && long.endsWith(`/${short}`);
}

/**
 * Pairs each code frame with the stack line it was read from, to show its function
 * and column. First by the same file and line. Failing that (the agent resolved the
 * frame through a source map itself, so it points at `src/*.ts` while the stack
 * still says `dist/*.js`), by the same module path below the source and build roots
 * (`modulePath`), among the in-app stack lines after the previous match. The
 * function is the same in both, but the stack's column is the compiled one, so it
 * is left out. When no line, or lines of more than one file, could be the match,
 * the frame keeps null for both rather than a guess.
 */
export function describeCodeFrames(
  stack: string | null | undefined,
  codeFrames: readonly unknown[] | null | undefined,
): CodeFrameView[] {
  const frames = parseStack(stack);
  const used = new Set<number>();
  let previous = -1;
  return (codeFrames ?? []).filter(isUsable).map((frame) => {
    const file = normalizeFile(frame.file);
    let index = frames.findIndex(
      (candidate, i) =>
        !used.has(i) &&
        candidate.file === file &&
        candidate.line === frame.line,
    );
    const exact = index !== -1;
    if (!exact) index = moduleMatch(frames, file, previous, used);
    if (index !== -1) {
      used.add(index);
      previous = index;
    }
    const match = index === -1 ? undefined : frames[index];
    return {
      file: frame.file,
      line: frame.line,
      firstLine: frame.firstLine,
      lines: frame.lines,
      functionName: match?.functionName ?? null,
      column: exact ? (match?.column ?? null) : null,
      isTopOfStack: index === 0,
    };
  });
}

/** The first stack line of the same module after `previous`, or -1 when none or ambiguous. */
function moduleMatch(
  frames: StackFrame[],
  file: string,
  previous: number,
  used: Set<number>,
): number {
  const path = modulePath(file);
  if (path === null) return -1;
  const candidates = frames
    .map((candidate, i) => ({ candidate, i }))
    .filter(({ candidate, i }) => {
      if (i <= previous || used.has(i) || !isInApp(candidate.file))
        return false;
      const other = modulePath(candidate.file);
      return other !== null && sameModule(path, other);
    });
  // Lines of one file (a recursion) are one answer; two files are a guess.
  if (new Set(candidates.map(({ candidate }) => candidate.file)).size !== 1)
    return -1;
  return candidates[0].i;
}

/** `file:line:column`, or `file:line` when the column is unknown. */
export function frameLocation(frame: {
  file: string;
  line: number;
  column: number | null;
}): string {
  return `${frame.file}:${frame.line}${frame.column === null ? '' : `:${frame.column}`}`;
}

export interface LogSourceInfo {
  sourceLocation: string | null;
  sourceBasename: string | null;
  frameView: CodeFrameView | null;
  remainingAttributes: Record<string, unknown> | null;
}

/** Extracts `sourceFile`/`sourceLine`/`sourceFrame` metadata attached to log attributes. */
export function extractLogSourceInfo(
  attributes: Record<string, unknown> | null | undefined,
): LogSourceInfo {
  if (!attributes) {
    return {
      sourceLocation: null,
      sourceBasename: null,
      frameView: null,
      remainingAttributes: null,
    };
  }
  const sourceFile =
    typeof attributes.sourceFile === 'string' && attributes.sourceFile
      ? attributes.sourceFile
      : null;
  const sourceLine =
    typeof attributes.sourceLine === 'number' &&
    Number.isInteger(attributes.sourceLine) &&
    attributes.sourceLine > 0
      ? attributes.sourceLine
      : null;
  const sourceFunction =
    typeof attributes.sourceFunction === 'string' && attributes.sourceFunction
      ? attributes.sourceFunction
      : null;
  const sourceLocation = sourceFile
    ? `${sourceFile}${sourceLine !== null ? `:${sourceLine}` : ''}`
    : null;
  const sourceBasename = sourceFile
    ? `${sourceFile.slice(sourceFile.lastIndexOf('/') + 1)}${sourceLine !== null ? `:${sourceLine}` : ''}`
    : null;

  let frameView: CodeFrameView | null = null;
  const rawFrame = attributes.sourceFrame;
  if (typeof rawFrame === 'object' && rawFrame !== null) {
    const f = rawFrame as Record<string, unknown>;
    if (
      typeof f.file === 'string' &&
      typeof f.line === 'number' &&
      Number.isInteger(f.line) &&
      typeof f.firstLine === 'number' &&
      Number.isInteger(f.firstLine) &&
      Array.isArray(f.lines) &&
      f.lines.length > 0 &&
      f.lines.every((l) => typeof l === 'string') &&
      f.line >= f.firstLine &&
      f.line < f.firstLine + f.lines.length
    ) {
      frameView = {
        file: f.file,
        line: f.line,
        firstLine: f.firstLine,
        lines: f.lines,
        functionName: sourceFunction,
        column: null,
        isTopOfStack: true,
      };
    }
  }

  const { sourceFrame: _omitted, ...rest } = attributes;
  return {
    sourceLocation,
    sourceBasename,
    frameView,
    remainingAttributes: Object.keys(rest).length > 0 ? rest : null,
  };
}
