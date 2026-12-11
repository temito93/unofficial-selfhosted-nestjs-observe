import { ApplicationBadge } from '@/components/data/badges';
import { ScopedLink } from '@/components/scoped-link';
import { useApplicationNames } from '@/features/applications/use-application-names';
import { useTimezone } from '@/features/timezone/timezone-context';
import type { LogItemDto, LogLevel } from '@/lib/api/generated/api';
import {
  formatFullDateTime,
  formatPreciseTime,
  formatTime,
} from '@/lib/format';
import { paths } from '@/lib/paths';
import { useProjectRef } from '@/lib/scope-hooks';
import { cn } from '@/lib/utils';
import { ArrowUpRightIcon, ChevronRightIcon } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { LogDetailSheet } from './log-detail-sheet';

const ROW =
  'grid grid-cols-[18px_64px_56px_minmax(0,1fr)_auto] md:grid-cols-[18px_102px_58px_minmax(0,130px)_minmax(0,140px)_minmax(0,1fr)_auto] items-center gap-x-3 px-4';

const LEVEL_TEXT_CLASS: Record<LogLevel, string> = {
  fatal: 'font-semibold text-[#d13a6b]',
  error: 'text-[#f25a72]',
  warn: 'text-amber-700 dark:text-[#ffc2cd]',
  log: 'text-foreground/75',
  debug: 'text-muted-foreground',
  verbose: 'text-muted-foreground/55',
};

function formatSourceShort(
  attributes: Record<string, unknown> | null,
): { short: string; full: string } | null {
  if (!attributes) return null;
  const file =
    typeof attributes.sourceFile === 'string' && attributes.sourceFile
      ? attributes.sourceFile
      : null;
  if (!file) return null;
  const line =
    typeof attributes.sourceLine === 'number' &&
    Number.isInteger(attributes.sourceLine) &&
    attributes.sourceLine > 0
      ? attributes.sourceLine
      : null;
  const base = file.slice(file.lastIndexOf('/') + 1);
  return {
    short: line !== null ? `${base}:${line}` : base,
    full: line !== null ? `${file}:${line}` : file,
  };
}

function renderMessageWithHighlight(
  text: string,
  query: string | undefined,
): ReactNode {
  const needle = query?.trim();
  if (!needle) return text;
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const matchAt = lowerText.indexOf(lowerNeedle);
  if (matchAt === -1) return text;

  const parts: ReactNode[] = [];
  let cursor = 0;
  let idx = matchAt;
  let key = 0;
  while (idx !== -1) {
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(
      <mark
        key={key++}
        className="rounded-xs bg-[#f25a72]/30 px-0.5 text-foreground"
      >
        {text.slice(idx, idx + needle.length)}
      </mark>,
    );
    cursor = idx + needle.length;
    idx = lowerText.indexOf(lowerNeedle, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

/**
 * Dense monospace log stream styled after official NestJS Observe: plain
 * colored levels, red/rose left borders, sibling trace highlighting, optional
 * density header, and slide-over JSON/code-frame detail sheet on click.
 */
export function LogStream({
  logs,
  showTraceLinks = true,
  highlightQuery,
  header,
  footer,
}: {
  logs: readonly LogItemDto[];
  showTraceLinks?: boolean;
  highlightQuery?: string;
  header?: ReactNode;
  footer?: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredTraceId, setHoveredTraceId] = useState<string | null>(null);
  const names = useApplicationNames();
  const selectedIndex =
    selectedId !== null ? logs.findIndex((log) => log.id === selectedId) : -1;

  const traceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of logs) {
      if (!log.traceId) continue;
      counts.set(log.traceId, (counts.get(log.traceId) ?? 0) + 1);
    }
    return counts;
  }, [logs]);

  const hoveredHasSiblings =
    hoveredTraceId !== null && (traceCounts.get(hoveredTraceId) ?? 0) > 1;

  return (
    <>
      <div className="min-w-0 overflow-hidden rounded-2xl border bg-card font-mono text-[13px] shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset]">
        {header}
        <div className="overflow-x-auto">
          <div className="min-w-[36rem]">
            <div
              className={cn(
                ROW,
                'h-10 items-center border-b bg-card-header/70 text-[11px] tracking-[0.08em] text-muted-foreground uppercase',
              )}
            >
              <span />
              <span>Time</span>
              <span>Level</span>
              <span className="hidden md:inline">Service</span>
              <span className="hidden md:inline">Context</span>
              <span>Message</span>
              <span />
            </div>
            {logs.length === 0 ? (
              <div className="px-4 py-8 text-center font-sans text-sm text-muted-foreground">
                No log lines match the selected level group.
              </div>
            ) : (
              logs.map((log) => (
                <LogLine
                  key={log.id}
                  log={log}
                  serviceName={names.get(log.applicationId) ?? log.serviceId}
                  selected={log.id === selectedId}
                  showTraceLink={showTraceLinks}
                  traceCount={
                    log.traceId ? (traceCounts.get(log.traceId) ?? 1) : 0
                  }
                  traceSiblingLit={
                    hoveredHasSiblings && log.traceId === hoveredTraceId
                  }
                  traceDimmed={
                    hoveredHasSiblings && log.traceId !== hoveredTraceId
                  }
                  highlightQuery={highlightQuery}
                  onHoverTrace={setHoveredTraceId}
                  onSelect={() => setSelectedId(log.id)}
                />
              ))
            )}
          </div>
        </div>
        {footer ? (
          <div className="flex items-center justify-center gap-3 border-t px-4 py-4 font-sans">
            {footer}
          </div>
        ) : null}
      </div>

      <LogDetailSheet
        logs={logs}
        selectedIndex={selectedIndex}
        onSelectIndex={(index) => {
          const next = logs[index];
          if (next) setSelectedId(next.id);
        }}
        onClose={() => setSelectedId(null)}
        showTraceLinks={showTraceLinks}
      />
    </>
  );
}

const LogLine = memo(function LogLine({
  log,
  serviceName,
  selected,
  showTraceLink,
  traceCount,
  traceSiblingLit,
  traceDimmed,
  highlightQuery,
  onHoverTrace,
  onSelect,
}: {
  log: LogItemDto;
  serviceName: string;
  selected: boolean;
  showTraceLink: boolean;
  traceCount: number;
  traceSiblingLit: boolean;
  traceDimmed: boolean;
  highlightQuery?: string;
  onHoverTrace: (traceId: string | null) => void;
  onSelect: () => void;
}) {
  const project = useProjectRef();
  const {
    state: { timeZone, offsetLabel },
  } = useTimezone();
  const failed = log.level === 'error' || log.level === 'fatal';
  const warned = log.level === 'warn';
  const sourceShort = formatSourceShort(log.attributes);
  const precise = formatPreciseTime(log.timestamp, timeZone);
  const dotAt = precise.lastIndexOf('.');
  const hms = dotAt === -1 ? precise : precise.slice(0, dotAt);
  const ms = dotAt === -1 ? '' : precise.slice(dotAt);
  const showPersistentTrace = traceCount > 1 || failed;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={selected}
      onClick={onSelect}
      onMouseEnter={() => {
        if (log.traceId) onHoverTrace(log.traceId);
      }}
      onMouseLeave={() => {
        if (log.traceId) onHoverTrace(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        ROW,
        'group min-h-[32px] cursor-pointer border-b border-border/50 py-1.5 text-left transition-[background-color,opacity] last:border-b-0 [content-visibility:auto] [contain-intrinsic-size:auto_32px] hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.05] focus-visible:outline-none',
        warned && 'shadow-[inset_2px_0_0_rgba(255,194,205,0.45)]',
        failed &&
          'bg-[#f25a72]/[0.07] shadow-[inset_2px_0_0_#f25a72] hover:bg-[#f25a72]/[0.11]',
        traceSiblingLit &&
          !failed &&
          'bg-foreground/[0.05] shadow-[inset_2px_0_0_rgba(255,255,255,0.55)]',
        traceDimmed && 'opacity-40',
        selected && 'bg-foreground/[0.07]',
      )}
    >
      <ChevronRightIcon
        className={cn(
          'size-3.5 text-muted-foreground/70 transition-transform',
          selected && 'rotate-90 text-foreground',
        )}
      />

      <time
        className="whitespace-nowrap tabular-nums"
        dateTime={log.timestamp}
        title={`${formatFullDateTime(log.timestamp, undefined, timeZone)} (${offsetLabel}) · ${log.timestamp}`}
      >
        <span className="hidden md:inline">
          <span className="text-foreground/75">{hms}</span>
          <span className="text-muted-foreground/60">{ms}</span>
        </span>
        <span className="text-foreground/75 md:hidden">
          {formatTime(log.timestamp, timeZone)}
        </span>
      </time>

      <span
        className={cn(
          'text-[11px] tracking-[0.05em] uppercase',
          log.level ? LEVEL_TEXT_CLASS[log.level] : 'text-muted-foreground',
        )}
      >
        {log.level ?? '–'}
      </span>

      <span className="hidden min-w-0 md:inline-flex">
        <ApplicationBadge name={serviceName} className="max-w-full" />
      </span>

      <span
        className="hidden truncate text-foreground/65 md:inline"
        title={log.context ?? undefined}
      >
        {log.context ?? ''}
      </span>

      <span className="flex min-w-0 items-center gap-2">
        <span
          className="inline-flex shrink-0 rounded bg-secondary px-1 py-0.5 text-[10px] text-muted-foreground md:hidden"
          title={serviceName}
        >
          {serviceName}
        </span>
        <span
          className={cn(
            'min-w-0 truncate leading-[19px]',
            failed ? 'text-[#f25a72]' : 'text-foreground/90',
          )}
        >
          {renderMessageWithHighlight(log.text, highlightQuery)}
        </span>
        {sourceShort ? (
          <span
            className="hidden shrink-0 rounded bg-secondary/75 px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline"
            title={sourceShort.full}
          >
            {sourceShort.short}
          </span>
        ) : null}
      </span>

      {showTraceLink && log.traceId ? (
        <ScopedLink
          to={paths.trace(project, log.traceId)}
          onClick={(event) => event.stopPropagation()}
          className={cn(
            'inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground transition-opacity hover:text-[#ffc2cd] hover:underline',
            showPersistentTrace
              ? 'opacity-90'
              : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
          )}
          title={`Trace ${log.traceId}`}
        >
          <span>
            {traceCount > 1 ? `${traceCount} lines · trace` : 'trace'}
          </span>
          <ArrowUpRightIcon className="size-3" />
        </ScopedLink>
      ) : (
        <span />
      )}
    </div>
  );
});
