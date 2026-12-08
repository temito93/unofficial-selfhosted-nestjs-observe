import { SqlBlock } from '@/components/data/code-block';
import { CopyButton } from '@/components/data/copy';
import {
  KeyValue,
  KeyValueList,
  RecordList,
} from '@/components/data/key-value';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { TraceSpanDto } from '@/lib/api/generated/api';
import { formatDuration } from '@/lib/format';
import { formatSql } from '@/lib/format-sql';
import { cn } from '@/lib/utils';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CodeIcon,
  DatabaseIcon,
  GlobeIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorPanel } from './error-panel';
import {
  collectParentIds,
  countSpans,
  extractSqlStatement,
  findCriticalPathIds,
  flattenAllSpans,
  flattenSpans,
  maxSpanEnd,
  spanFailed,
  spanKind,
  spanLabel,
  spanSummary,
  type FlatSpan,
  type SpanKind,
} from './span-kind';

const DEPTH_BAR_COLORS = [
  'bg-[#a9898e]',
  'bg-[#927479]',
  'bg-[#766367]',
  'bg-[#5b5254]',
];

function barColorForDepth(depth: number, failed: boolean): string {
  if (failed) return 'bg-[#ea2845]';
  return DEPTH_BAR_COLORS[Math.min(depth, DEPTH_BAR_COLORS.length - 1)];
}

const ROW_GRID =
  'grid grid-cols-[minmax(160px,42%)_1fr_84px] md:grid-cols-[minmax(220px,42%)_1fr_116px] items-center gap-3 px-4';

type ViewMode = 'waterfall' | 'flame';

interface TraceWaterfallProps {
  /** Label of the root execution, e.g. the operationId or `queue/name`. */
  rootLabel: string;
  /** Duration of the root execution in ms. */
  durationMs: number;
  rootFailed: boolean;
  spans: readonly TraceSpanDto[];
}

/**
 * Official NestJS Observe style Waterfall & Flame view: depth-shaded bars,
 * 25%/50%/75% clock gridlines, hover/pinned scrubbing playhead, animated Replay,
 * Critical Path isolation, and expandable span + SQL details.
 */
export const TraceWaterfall = memo(function TraceWaterfall({
  rootLabel,
  durationMs,
  rootFailed,
  spans,
}: TraceWaterfallProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('waterfall');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [scrubPct, setScrubPct] = useState<number | null>(null);
  const [pinnedPct, setPinnedPct] = useState<number | null>(null);
  const [replaying, setReplaying] = useState(false);
  const rafRef = useRef<number | null>(null);
  const replayOriginRef = useRef(0);

  const total = useMemo(
    () => Math.max(durationMs, maxSpanEnd(spans), 0.001),
    [durationMs, spans],
  );
  const rows = useMemo(
    () => flattenSpans(spans, collapsed),
    [spans, collapsed],
  );
  const allRows = useMemo(() => flattenAllSpans(spans), [spans]);
  const criticalIds = useMemo(() => findCriticalPathIds(spans), [spans]);
  const spanCount = useMemo(() => countSpans(spans), [spans]);

  useEffect(() => {
    if (!replaying) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }
    const startFrom = replayOriginRef.current;
    const remaining = Math.max(0.001, 1 - startFrom);
    const duration = 1800 * remaining;
    const startTime = performance.now();
    const step = (now: number) => {
      const progress = Math.min(
        1,
        startFrom + ((now - startTime) / duration) * remaining,
      );
      setPinnedPct(progress);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setReplaying(false);
        setPinnedPct(null);
      }
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [replaying]);

  const toggleReplay = () => {
    if (replaying) {
      setReplaying(false);
    } else {
      const startFrom = pinnedPct !== null && pinnedPct < 0.995 ? pinnedPct : 0;
      replayOriginRef.current = startFrom;
      setPinnedPct(startFrom);
      setReplaying(true);
    }
  };

  const resetReplay = () => {
    setReplaying(false);
    setPinnedPct(null);
    setScrubPct(null);
  };

  const toggleCollapsed = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const activePlayhead = replaying ? pinnedPct : (scrubPct ?? pinnedPct);
  const playheadMs = activePlayhead !== null ? activePlayhead * total : null;
  const runningSpanCount =
    playheadMs === null
      ? 0
      : allRows.reduce(
          (count, row) =>
            playheadMs >= row.start &&
            playheadMs <= row.start + (row.duration ?? 0)
              ? count + 1
              : count,
          0,
        );
  const maxDepth = useMemo(
    () => allRows.reduce((m, r) => Math.max(m, r.depth), 0),
    [allRows],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border bg-background/60 p-0.5 font-mono text-[11px] font-semibold tracking-wider uppercase">
            <button
              type="button"
              onClick={() => setViewMode('waterfall')}
              className={cn(
                'rounded-full px-3 py-1 transition-colors',
                viewMode === 'waterfall'
                  ? 'border border-[#ea2845]/60 bg-[#ea2845]/10 text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Waterfall
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flame')}
              className={cn(
                'rounded-full px-3 py-1 transition-colors',
                viewMode === 'flame'
                  ? 'border border-[#ea2845]/60 bg-[#ea2845]/10 text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Flame
            </button>
          </div>

          {viewMode === 'waterfall' ? (
            <button
              type="button"
              aria-pressed={replaying}
              onClick={toggleReplay}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] font-semibold tracking-wider uppercase transition-colors',
                replaying
                  ? 'border-[#ea2845] bg-[#ea2845]/15 text-foreground'
                  : 'border-border bg-background/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground',
              )}
            >
              {replaying ? (
                <>
                  <PauseIcon className="size-2.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <PlayIcon className="size-2.5" />
                  <span>Play</span>
                </>
              )}
            </button>
          ) : null}

          {viewMode === 'waterfall' && (pinnedPct !== null || replaying) ? (
            <button
              type="button"
              onClick={resetReplay}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background/40 px-2.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              <RotateCcwIcon className="size-2.5" />
              <span>Reset</span>
            </button>
          ) : null}

          {spanCount > 0 && viewMode === 'waterfall' ? (
            <button
              type="button"
              onClick={() => setCriticalOnly((v) => !v)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[10px] font-semibold tracking-wider uppercase transition-colors',
                criticalOnly
                  ? 'border-[#d13a6b] bg-[#d13a6b]/15 text-foreground shadow-[0_0_12px_rgba(209,58,107,0.2)]'
                  : 'border-border bg-background/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground',
              )}
            >
              Critical path
            </button>
          ) : null}

          {viewMode === 'waterfall' && playheadMs !== null ? (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              <strong className="font-semibold text-foreground">
                +{formatDuration(playheadMs)}
              </strong>{' '}
              · {runningSpanCount} {runningSpanCount === 1 ? 'span' : 'spans'}{' '}
              running
            </span>
          ) : criticalOnly && viewMode === 'waterfall' ? (
            <span className="hidden font-mono text-[11px] text-muted-foreground xl:inline">
              Highlights the spans that decided the duration — values switch to
              own time
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {viewMode === 'waterfall' ? (
            <button
              type="button"
              onClick={toggleReplay}
              className={cn(
                'group relative inline-flex h-[30px] items-center gap-2 overflow-hidden rounded-full border px-3 font-mono text-[11px] font-semibold tracking-[0.06em] uppercase transition-all duration-200 active:translate-y-px',
                replaying
                  ? 'border-[#ea2845] bg-gradient-to-b from-[#ea2845]/[0.22] to-[#ea2845]/[0.10] text-foreground shadow-[0_0_0_3px_rgba(234,40,69,0.16),0_8px_28px_rgba(234,40,69,0.32)]'
                  : 'border-[#ea2845]/60 bg-gradient-to-b from-[#ea2845]/[0.22] to-[#ea2845]/[0.10] text-foreground shadow-[0_6px_20px_rgba(234,40,69,0.18)] hover:border-[#ea2845] hover:shadow-[0_0_0_3px_rgba(234,40,69,0.16),0_8px_28px_rgba(234,40,69,0.32)]',
              )}
            >
              {replaying ? (
                <span
                  aria-hidden
                  style={{ transform: `scaleX(${pinnedPct ?? 0})` }}
                  className="pointer-events-none absolute inset-0 origin-left bg-gradient-to-r from-[#ea2845]/30 to-[#ea2845]/55"
                />
              ) : null}
              <span className="relative z-10 inline-grid size-5 place-items-center rounded-full bg-[#ea2845] text-white shadow-[0_0_12px_rgba(234,40,69,0.65)] transition-transform duration-200 group-hover:scale-108">
                {replaying ? (
                  <PauseIcon className="size-2.5" />
                ) : (
                  <PlayIcon className="ml-0.5 size-2.5" />
                )}
              </span>
              <span className="relative z-10 flex items-center gap-1.5 tabular-nums">
                <span>{replaying ? 'Pause' : 'Replay'}</span>
                <span className="text-muted-foreground">·</span>
                <span>
                  {replaying
                    ? formatDuration(playheadMs ?? 0)
                    : formatDuration(durationMs)}
                </span>
              </span>
            </button>
          ) : null}

          {spanCount > 0 && viewMode === 'waterfall' ? (
            <div className="flex gap-1">
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setCollapsed(new Set())}
              >
                Expand all
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setCollapsed(new Set(collectParentIds(spans)))}
              >
                Collapse all
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {viewMode === 'flame' ? (
        <FlameGraph
          rows={allRows}
          total={total}
          maxDepth={maxDepth}
          selected={selected}
          onSelect={(id) =>
            setSelected((current) => (current === id ? null : id))
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-background/30">
          <div className="min-w-[40rem] text-xs">
            <div
              className={cn(
                ROW_GRID,
                'h-10 border-b bg-card-header/70 font-mono text-[11px] text-muted-foreground',
              )}
            >
              <span className="truncate font-semibold text-foreground/85">
                Request{' '}
                <span className="font-normal text-muted-foreground">
                  {formatDuration(durationMs)}
                </span>
              </span>
              <div className="relative flex h-full items-center">
                <div className="flex w-full items-center justify-between text-[10px] tabular-nums">
                  <span>0 ms</span>
                  <span>{formatDuration(total * 0.5)}</span>
                  <span>{formatDuration(total)}</span>
                </div>
                {[0.25, 0.5, 0.75].map((tick) => (
                  <span
                    key={tick}
                    aria-hidden
                    style={{ left: `${tick * 100}%` }}
                    className="absolute bottom-0 h-1.5 w-px bg-foreground/20"
                  />
                ))}
                {activePlayhead !== null && playheadMs !== null ? (
                  <div
                    aria-hidden
                    style={{ left: `${activePlayhead * 100}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 z-20"
                  >
                    <span className="absolute -top-0.5 left-0 flex -translate-x-1/2 flex-col items-center">
                      <span className="rounded-full bg-foreground px-2 py-0.5 font-mono text-[10px] leading-tight font-semibold whitespace-nowrap text-background tabular-nums shadow-md">
                        {formatDuration(playheadMs)}
                      </span>
                      <span className="size-0 border-x-4 border-t-4 border-x-transparent border-t-foreground" />
                    </span>
                    <span className="absolute top-4 bottom-0 left-0 w-px bg-foreground/55" />
                  </div>
                ) : null}
              </div>
              <span className="text-right text-[10px] tracking-[0.08em] uppercase">
                Duration
              </span>
            </div>

            <div
              className={cn(
                ROW_GRID,
                'relative h-9 border-b border-border/50 bg-foreground/[0.02]',
              )}
            >
              <span
                className="truncate font-mono text-[13px] font-medium"
                title={rootLabel}
              >
                {rootLabel}
              </span>
              <TimelineTrack
                left={0}
                width={durationMs / total}
                barClass={rootFailed ? 'bg-[#ea2845]' : 'bg-[#a9898e]'}
                playheadPct={activePlayhead}
                onScrub={setScrubPct}
                onPin={(pct) => {
                  setReplaying(false);
                  setPinnedPct((cur) => (cur === pct ? null : pct));
                }}
              />
              <span className="text-right font-mono text-xs text-foreground/85 tabular-nums">
                {formatDuration(durationMs)}
              </span>
            </div>

            {rows.length === 0 ? (
              <p className="px-4 py-6 text-center text-muted-foreground">
                No spans were captured for this execution.
              </p>
            ) : (
              rows.map((row) => (
                <SpanRow
                  key={row.id}
                  row={row}
                  total={total}
                  isCollapsed={collapsed.has(row.id)}
                  isSelected={selected === row.id}
                  isCritical={criticalIds.has(row.id)}
                  criticalMode={criticalOnly}
                  playheadPct={activePlayhead}
                  onScrub={setScrubPct}
                  onPin={(pct) => {
                    setReplaying(false);
                    setPinnedPct(pct);
                  }}
                  onToggleCollapsed={toggleCollapsed}
                  onSelect={(id) =>
                    setSelected((current) => (current === id ? null : id))
                  }
                />
              ))
            )}
          </div>
        </div>
      )}

      {selected !== null && viewMode === 'flame'
        ? (() => {
            const picked = allRows.find((r) => r.id === selected);
            return picked ? <SpanDetails row={picked} total={total} /> : null;
          })()
        : null}

      <p className="font-mono text-[11px] leading-relaxed text-muted-foreground">
        Bars are positioned on the request&apos;s clock: the left edge is when
        the span started, the width how long it ran. Overlapping bars ran
        concurrently. Move across the tracks to scrub the clock; click a span to
        inspect.
      </p>
    </div>
  );
});

function FlameGraph({
  rows,
  total,
  maxDepth,
  selected,
  onSelect,
}: {
  rows: FlatSpan[];
  total: number;
  maxDepth: number;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const levels = Array.from({ length: maxDepth + 1 }, (_, depth) =>
    rows.filter((r) => r.depth === depth),
  );
  if (rows.length === 0) {
    return (
      <p className="rounded-xl border px-4 py-6 text-center text-xs text-muted-foreground">
        No spans were captured for this execution.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1 overflow-x-auto rounded-xl border bg-background/40 p-3">
      {levels.map((levelRows, depth) => (
        <div key={depth} className="relative h-7 w-full min-w-[36rem]">
          {levelRows.map((row) => {
            const leftPct = Math.min(Math.max(row.start / total, 0), 1) * 100;
            const widthPct =
              row.duration === null
                ? 0.4
                : Math.max(
                    0.5,
                    Math.min(row.duration / total, 1 - leftPct / 100) * 100,
                  );
            const failed = spanFailed(row.span);
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => onSelect(row.id)}
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                }}
                title={`${spanLabel(row.span)} · ${formatDuration(row.duration)} (self ${formatDuration(row.selfMs)})`}
                className={cn(
                  'animate-observe-flame-in absolute top-0 flex h-6 items-center overflow-hidden rounded-[4px] border border-black/25 px-1.5 text-left font-mono text-[11px] font-medium text-white transition-[filter] hover:brightness-125',
                  barColorForDepth(depth, failed),
                  selected === row.id && 'ring-2 ring-white/80',
                )}
              >
                <span className="truncate">{spanLabel(row.span)}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function TimelineTrack({
  left,
  width,
  barClass,
  playheadPct,
  onScrub,
  onPin,
  highlightOwnBar = false,
  ownRatio = 0,
}: {
  left: number;
  width: number | null;
  barClass: string;
  playheadPct: number | null;
  onScrub?: (pct: number | null) => void;
  onPin?: (pct: number) => void;
  highlightOwnBar?: boolean;
  ownRatio?: number;
}) {
  const clampedLeft = Math.min(Math.max(left, 0), 1);
  const clampedWidth =
    width === null ? 0.004 : Math.min(Math.max(width, 0), 1 - clampedLeft);
  const spanEnd = clampedLeft + clampedWidth;
  const replayState: 'idle' | 'pending' | 'running' | 'done' =
    playheadPct === null
      ? 'idle'
      : playheadPct < clampedLeft
        ? 'pending'
        : playheadPct <= spanEnd
          ? 'running'
          : 'done';
  const renderedWidth =
    replayState === 'pending'
      ? '2px'
      : replayState === 'running' && playheadPct !== null
        ? width === null
          ? '3px'
          : `max(2px, ${Math.max(0, Math.min(clampedWidth, playheadPct - clampedLeft)) * 100}%)`
        : width === null
          ? '3px'
          : `max(3px, ${clampedWidth * 100}%)`;

  const computePct = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  };

  return (
    <div
      className="relative h-9 w-full cursor-ew-resize select-none"
      onMouseMove={(event) => onScrub?.(computePct(event))}
      onMouseLeave={() => onScrub?.(null)}
      onClick={(event) => {
        if (onPin) {
          onPin(computePct(event));
        }
      }}
    >
      {[0.25, 0.5, 0.75].map((tick) => (
        <span
          key={tick}
          aria-hidden
          style={{ left: `${tick * 100}%` }}
          className="pointer-events-none absolute inset-y-0 w-px bg-foreground/[0.045]"
        />
      ))}

      <div
        className={cn(
          'absolute top-1/2 h-2.5 -translate-y-1/2 rounded-[3px] transition-[filter,opacity] duration-150 group-hover:brightness-125',
          playheadPct === null && 'animate-observe-flame-in',
          replayState === 'pending' && 'opacity-50',
          replayState === 'running' && 'brightness-115',
          barClass,
        )}
        style={{
          left: `${clampedLeft * 100}%`,
          width: renderedWidth,
        }}
      >
        {highlightOwnBar && ownRatio > 0 ? (
          <span
            style={{ width: `${Math.min(100, ownRatio * 100)}%` }}
            className="block h-[2px] rounded-full bg-[#d13a6b] shadow-[0_0_6px_#d13a6b]"
          />
        ) : null}
      </div>

      {playheadPct !== null ? (
        <span
          aria-hidden
          style={{ left: `${playheadPct * 100}%` }}
          className="pointer-events-none absolute inset-y-0 w-px bg-foreground/55"
        />
      ) : null}
    </div>
  );
}

const SpanRow = memo(function SpanRow({
  row,
  total,
  isCollapsed,
  isSelected,
  isCritical,
  criticalMode,
  playheadPct,
  onScrub,
  onPin,
  onToggleCollapsed,
  onSelect,
}: {
  row: FlatSpan;
  total: number;
  isCollapsed: boolean;
  isSelected: boolean;
  isCritical: boolean;
  criticalMode: boolean;
  playheadPct: number | null;
  onScrub: (pct: number | null) => void;
  onPin: (pct: number) => void;
  onToggleCollapsed: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const { span } = row;
  const kind: SpanKind = spanKind(span);
  const failed = spanFailed(span);
  const summary = spanSummary(span.tags);
  const hasChildren = span.children.length > 0;
  const isManual = span.origin === 'manual';
  const dimmed = criticalMode && !isCritical;
  const spanStartPct = total > 0 ? row.start / total : 0;
  const spanEndPct = total > 0 ? (row.start + (row.duration ?? 0)) / total : 0;
  const replayState: 'idle' | 'pending' | 'running' | 'done' =
    playheadPct === null
      ? 'idle'
      : playheadPct < spanStartPct
        ? 'pending'
        : playheadPct <= spanEndPct
          ? 'running'
          : 'done';
  const pct =
    row.duration !== null && total > 0
      ? Math.round((row.duration / total) * 100)
      : null;
  const ownRatio =
    row.duration && row.duration > 0 ? row.selfMs / row.duration : 0;

  return (
    <div
      className={cn(
        'border-b border-border/50 transition-opacity duration-150 last:border-b-0',
        isSelected && 'bg-foreground/[0.04]',
        (dimmed || replayState === 'pending') && 'opacity-30',
        criticalMode && isCritical && 'shadow-[inset_2px_0_0_#d13a6b]',
      )}
    >
      <div
        className={cn(
          ROW_GRID,
          'group min-h-[36px] transition-colors duration-100 hover:bg-foreground/[0.035]',
          replayState === 'running' && 'bg-foreground/[0.045]',
          failed && 'bg-[#ea2845]/[0.05] shadow-[inset_2px_0_0_#ea2845]',
        )}
      >
        <div
          className="flex min-w-0 items-center gap-1.5 py-1"
          style={{ paddingLeft: `${row.depth * 16}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              className="rounded p-0.5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
              aria-label={isCollapsed ? 'Expand span' : 'Collapse span'}
              aria-expanded={!isCollapsed}
              onClick={() => onToggleCollapsed(row.id)}
            >
              {isCollapsed ? (
                <ChevronRightIcon className="size-3.5" />
              ) : (
                <ChevronDownIcon className="size-3.5" />
              )}
            </button>
          ) : kind === 'db' ? (
            <button
              type="button"
              className="rounded p-0.5 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
              aria-label={
                isSelected ? 'Hide query details' : 'Show query details'
              }
              aria-expanded={isSelected}
              onClick={() => onSelect(row.id)}
            >
              {isSelected ? (
                <ChevronDownIcon className="size-3.5" />
              ) : (
                <ChevronRightIcon className="size-3.5" />
              )}
            </button>
          ) : (
            <span className="w-4.5 shrink-0" />
          )}

          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            aria-expanded={isSelected}
            onClick={() => onSelect(row.id)}
          >
            {kind === 'db' ? (
              <span className="inline-grid size-5 shrink-0 place-items-center rounded bg-[#4cc9a4]/15 text-[#4cc9a4]">
                <DatabaseIcon className="size-3" />
              </span>
            ) : kind === 'http' ? (
              <span className="inline-grid size-5 shrink-0 place-items-center rounded bg-[#6aa9ff]/15 text-[#6aa9ff]">
                <GlobeIcon className="size-3" />
              </span>
            ) : isManual ? (
              <span className="inline-grid size-5 shrink-0 place-items-center rounded bg-[#f25a72]/15 text-[#f25a72]">
                <CodeIcon className="size-3" />
              </span>
            ) : null}

            <span
              className={cn(
                'min-w-0 truncate font-mono text-[12px]',
                summary && kind !== 'code' && 'max-w-[55%] shrink-0',
                failed
                  ? 'text-[#f25a72]'
                  : kind === 'db'
                    ? 'font-medium text-[#4cc9a4]'
                    : isManual
                      ? 'text-[#f25a72]'
                      : replayState === 'running'
                        ? 'font-medium text-foreground'
                        : 'text-foreground/90',
              )}
            >
              {spanLabel(span)}
            </span>

            {isManual ? (
              <span className="shrink-0 rounded border border-border bg-secondary/70 px-1.5 py-0.5 font-mono text-[9px] tracking-wider text-muted-foreground uppercase">
                span
              </span>
            ) : null}

            {failed ? (
              <span className="shrink-0 rounded bg-[#ea2845]/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-[#f25a72] uppercase">
                error
              </span>
            ) : null}

            {summary && kind !== 'code' ? (
              <span className="hidden min-w-0 truncate font-mono text-[11px] text-muted-foreground lg:inline">
                {summary}
              </span>
            ) : null}
          </button>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <div className="cursor-pointer">
              <TimelineTrack
                left={row.start / total}
                width={row.duration === null ? null : row.duration / total}
                barClass={barColorForDepth(row.depth, failed)}
                playheadPct={playheadPct}
                onScrub={onScrub}
                onPin={onPin}
                highlightOwnBar={criticalMode && isCritical}
                ownRatio={ownRatio}
              />
            </div>
          </TooltipTrigger>
          <TooltipContent side="top" align="start" className="max-w-md">
            <SpanTooltip row={row} total={total} />
          </TooltipContent>
        </Tooltip>

        <button
          type="button"
          onClick={() => onSelect(row.id)}
          className="flex items-baseline justify-end gap-1.5 text-right font-mono tabular-nums"
        >
          <span className="text-xs text-foreground/90">
            {formatDuration(row.duration)}
          </span>
          {pct !== null ? (
            <span className="hidden text-[10px] text-muted-foreground md:inline">
              {pct}%
            </span>
          ) : null}
        </button>
      </div>
      {isSelected ? <SpanDetails row={row} total={total} /> : null}
    </div>
  );
});

function SpanTooltip({ row, total }: { row: FlatSpan; total: number }) {
  const { span } = row;
  const pct =
    row.duration !== null && total > 0
      ? Math.round((row.duration / total) * 100)
      : 0;
  const entries = Object.entries(span.tags).slice(0, 4);
  return (
    <div className="flex flex-col gap-1 font-mono text-xs">
      <div className="font-semibold">{spanLabel(span)}</div>
      <div className="text-muted-foreground">
        {formatDuration(row.duration)} ({pct}%) · self{' '}
        {formatDuration(row.selfMs)} · +{formatDuration(row.start)}
      </div>
      {entries.map(([key, value]) => (
        <div key={key} className="truncate text-[11px]">
          <span className="text-muted-foreground">{key}:</span> {String(value)}
        </div>
      ))}
    </div>
  );
}

function SpanDetails({ row, total }: { row: FlatSpan; total: number }) {
  const { span } = row;
  const sqlStatement = extractSqlStatement(span.tags);
  const formattedSql = sqlStatement ? formatSql(sqlStatement) : null;
  const filteredTags = sqlStatement
    ? Object.fromEntries(
        Object.entries(span.tags).filter(
          ([key]) =>
            key !== 'db.statement' &&
            key !== 'statement' &&
            key !== 'sql' &&
            key !== 'query',
        ),
      )
    : span.tags;
  const pct =
    row.duration !== null && total > 0
      ? Math.round((row.duration / total) * 100)
      : 0;
  return (
    <div className="flex flex-col gap-4 border-t bg-black/25 px-5 py-4">
      {sqlStatement && formattedSql ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
              SQL statement · parameters stripped by agent
            </span>
            <CopyButton value={formattedSql} label="Copy SQL statement" />
          </div>
          <SqlBlock value={sqlStatement} />
        </div>
      ) : null}

      <KeyValueList>
        <KeyValue label="Method">
          <code>
            {span.className}.{span.methodName}
          </code>
        </KeyValue>
        <KeyValue label="Origin">{span.origin}</KeyValue>
        <KeyValue label="Start">+{formatDuration(row.start)}</KeyValue>
        <KeyValue label="Duration">
          {formatDuration(row.duration)} ({pct}%)
        </KeyValue>
        <KeyValue label="Self time">{formatDuration(row.selfMs)}</KeyValue>
        {span.spanId ? (
          <KeyValue label="Span ID">
            <code>{span.spanId}</code>
          </KeyValue>
        ) : null}
      </KeyValueList>

      {Object.keys(filteredTags).length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
            Tags
          </div>
          <RecordList record={filteredTags} />
        </div>
      ) : null}

      {typeof span.error === 'object' && span.error !== null ? (
        <ErrorPanel error={span.error} />
      ) : span.error === true ? (
        <p className="text-sm text-[#f25a72]">
          This span failed, but no error details were captured.
        </p>
      ) : null}
    </div>
  );
}
