import { frameLocation, type CodeFrameView } from '@/lib/code-frames';
import { cn } from '@/lib/utils';
import { ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

const CODE_TOKEN =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\[REDACTED\]|\b(?:async|await|const|let|var|return|throw|new|if|else|try|catch|finally|private|public|protected|readonly|export|import|from|class|interface|type|function|for|of|in|while|switch|case|default|null|undefined|true|false|this|instanceof|typeof)\b|\b(?:string|number|boolean|void|never|unknown|[A-Z][A-Za-z0-9_]{1,})\b|-?\d+(?:\.\d+)?)/g;

const KEYWORDS = new Set([
  'async',
  'await',
  'const',
  'let',
  'var',
  'return',
  'throw',
  'new',
  'if',
  'else',
  'try',
  'catch',
  'finally',
  'private',
  'public',
  'protected',
  'readonly',
  'export',
  'import',
  'from',
  'class',
  'interface',
  'type',
  'function',
  'for',
  'of',
  'in',
  'while',
  'switch',
  'case',
  'default',
  'null',
  'undefined',
  'true',
  'false',
  'this',
  'instanceof',
  'typeof',
]);

function highlightCodeLine(line: string): ReactNode {
  if (!line) return ' ';
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;
  for (const match of line.matchAll(CODE_TOKEN)) {
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(line.slice(cursor, start));
    const token = match[0];
    if (token.startsWith('//') || token.startsWith('/*')) {
      nodes.push(
        <span key={index++} className="text-muted-foreground/70 italic">
          {token}
        </span>,
      );
    } else if (token === '[REDACTED]') {
      nodes.push(
        <span
          key={index++}
          className="rounded bg-[#ea2845]/15 px-1 text-[#fa8b9c]"
        >
          {token}
        </span>,
      );
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith('`')
    ) {
      nodes.push(
        <span key={index++} className="text-[#4cc9a4]">
          {token}
        </span>,
      );
    } else if (KEYWORDS.has(token)) {
      nodes.push(
        <span key={index++} className="text-[#fa8b9c]">
          {token}
        </span>,
      );
    } else if (/^-?\d/.test(token)) {
      nodes.push(
        <span key={index++} className="text-chart-4">
          {token}
        </span>,
      );
    } else {
      nodes.push(
        <span key={index++} className="text-amber-700 dark:text-[#ffc2cd]">
          {token}
        </span>,
      );
    }
    cursor = start + token.length;
  }
  if (cursor < line.length) nodes.push(line.slice(cursor));
  return nodes;
}

/**
 * Visual tone for the primary frame highlight: errors use crimson red,
 * while log frames match their severity (`warn`, `log`, `debug`).
 */
export type CodeFrameTone = 'error' | 'warn' | 'log' | 'debug';

const TONE_STYLES: Record<
  CodeFrameTone,
  {
    card: string;
    headerBadge: string;
    row: string;
    gutter: string;
    lineBadge: string;
  }
> = {
  error: {
    card: 'border-[#ea2845]/35 bg-[#ea2845]/[0.05]',
    headerBadge: 'border-[#ea2845]/35 bg-[#ea2845]/15 text-[#f25a72]',
    row: 'bg-[#ea2845]/[0.16] shadow-[inset_2px_0_0_#ea2845]',
    gutter: 'font-semibold text-[#f25a72]',
    lineBadge: 'border-[#ea2845]/35 bg-[#ea2845]/20 text-[#f25a72]',
  },
  warn: {
    card: 'border-amber-500/35 bg-amber-500/[0.06]',
    headerBadge:
      'border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300',
    row: 'bg-amber-500/[0.15] shadow-[inset_2px_0_0_#f59e0b]',
    gutter: 'font-semibold text-amber-600 dark:text-amber-300',
    lineBadge:
      'border-amber-500/35 bg-amber-500/20 text-amber-700 dark:text-amber-300',
  },
  log: {
    card: 'border-[#4cc9a4]/35 bg-[#4cc9a4]/[0.05]',
    headerBadge:
      'border-[#4cc9a4]/35 bg-[#4cc9a4]/15 text-emerald-700 dark:text-[#4cc9a4]',
    row: 'bg-[#4cc9a4]/[0.14] shadow-[inset_2px_0_0_#4cc9a4]',
    gutter: 'font-semibold text-emerald-700 dark:text-[#4cc9a4]',
    lineBadge:
      'border-[#4cc9a4]/35 bg-[#4cc9a4]/20 text-emerald-700 dark:text-[#4cc9a4]',
  },
  debug: {
    card: 'border-border bg-foreground/[0.03]',
    headerBadge: 'border-border bg-foreground/[0.08] text-muted-foreground',
    row: 'bg-foreground/[0.08] shadow-[inset_2px_0_0_var(--muted-foreground)]',
    gutter: 'font-semibold text-foreground/80',
    lineBadge: 'border-border bg-foreground/10 text-muted-foreground',
  },
};

/**
 * Source around the in-app frames of an error or log, top of the stack first:
 * the target line is highlighted with syntax colors, and the first frame is open.
 */
export function CodeFrameList({
  frames,
  topMarker = 'Thrown at',
  tone = 'error',
}: {
  frames: CodeFrameView[];
  topMarker?: string;
  tone?: CodeFrameTone;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {frames.map((frame, index) => (
        <CodeFrame
          key={`${frame.file}:${frame.line}:${index}`}
          frame={frame}
          isPrimary={index === 0 && frame.isTopOfStack}
          marker={index === 0 && frame.isTopOfStack ? topMarker : 'Called from'}
          tone={tone}
          defaultOpen={index === 0}
        />
      ))}
    </div>
  );
}

function CodeFrame({
  frame,
  isPrimary,
  marker,
  tone,
  defaultOpen,
}: {
  frame: CodeFrameView;
  isPrimary: boolean;
  marker: string;
  tone: CodeFrameTone;
  defaultOpen: boolean;
}) {
  const location = frameLocation(frame);
  const lastLine = frame.firstLine + frame.lines.length - 1;
  const gutter = `${String(lastLine).length + 2}ch`;
  const toneStyle = TONE_STYLES[tone];
  return (
    <details
      open={defaultOpen}
      className={cn(
        'group min-w-0 overflow-hidden rounded-xl border transition-colors',
        isPrimary ? toneStyle.card : 'border-border bg-black/20',
      )}
    >
      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 transition-colors select-none hover:bg-foreground/[0.04] [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-mono text-[13px] font-semibold break-all">
              {frame.functionName ?? (
                <span className="font-normal text-muted-foreground">
                  Unknown function
                </span>
              )}
            </span>
            <span
              className="font-mono text-xs break-all text-muted-foreground"
              title={location}
            >
              {location}
            </span>
          </span>
          <span
            className={cn(
              'shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase',
              isPrimary
                ? toneStyle.headerBadge
                : 'border-border bg-foreground/[0.05] text-muted-foreground',
            )}
          >
            {marker}
          </span>
        </span>
      </summary>
      <div className="overflow-x-auto border-t bg-black/30 py-2 font-mono text-[13px] leading-[19px]">
        <ol className="w-max min-w-full">
          {frame.lines.map((text, i) => {
            const number = frame.firstLine + i;
            const current = number === frame.line;
            return (
              <li
                key={number}
                aria-current={current ? 'true' : undefined}
                className={cn('flex', current && toneStyle.row)}
              >
                <span
                  aria-hidden
                  style={{ width: gutter }}
                  className={cn(
                    'shrink-0 pr-3 text-right tabular-nums select-none',
                    current ? toneStyle.gutter : 'text-muted-foreground/70',
                  )}
                >
                  {number}
                </span>
                <span className="pr-4 whitespace-pre">
                  {highlightCodeLine(text)}
                  {current ? (
                    <span
                      className={cn(
                        'ml-4 inline-flex rounded border px-1.5 align-middle font-sans text-[10px] leading-4 font-semibold tracking-wide uppercase',
                        toneStyle.lineBadge,
                      )}
                    >
                      {marker}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </details>
  );
}
