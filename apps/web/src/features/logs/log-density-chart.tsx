import { useTimezone } from '@/features/timezone/timezone-context';
import type { LogItemDto } from '@/lib/api/generated/api';
import { formatFullDateTime, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useMemo, useState } from 'react';
import { computeLogDensity, type LogCategory } from './log-density';

export function LogDensityChart({
  logs,
  activeCategory,
  onSelectCategory,
}: {
  logs: readonly LogItemDto[];
  activeCategory: LogCategory;
  onSelectCategory: (category: LogCategory) => void;
}) {
  const {
    state: { timeZone },
  } = useTimezone();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const {
    buckets,
    maxTotal,
    errorCount,
    warnCount,
    otherCount,
    startIso,
    endIso,
  } = useMemo(() => computeLogDensity(logs), [logs]);

  const hovered = hoveredIndex !== null ? buckets[hoveredIndex] : null;
  const toggle = (category: Exclude<LogCategory, 'all'>) => {
    onSelectCategory(activeCategory === category ? 'all' : category);
  };

  return (
    <div className="border-b px-5 pt-4 pb-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
        <span className="font-mono font-semibold text-foreground tabular-nums">
          {logs.length.toLocaleString()} {logs.length === 1 ? 'line' : 'lines'}
        </span>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <LegendToggle
            colorClass="bg-[#f25a72]"
            count={errorCount}
            label="errors"
            dimmed={activeCategory !== 'all' && activeCategory !== 'error'}
            active={activeCategory === 'error'}
            onClick={() => toggle('error')}
          />
          <LegendToggle
            colorClass="bg-[#c88a96]"
            count={warnCount}
            label="warnings"
            dimmed={activeCategory !== 'all' && activeCategory !== 'warn'}
            active={activeCategory === 'warn'}
            onClick={() => toggle('warn')}
          />
          <LegendToggle
            colorClass="bg-zinc-500/80"
            count={otherCount}
            label="other lines"
            dimmed={activeCategory !== 'all' && activeCategory !== 'other'}
            active={activeCategory === 'other'}
            onClick={() => toggle('other')}
          />
        </div>

        <span className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
          {hovered ? (
            <span>
              {formatFullDateTime(
                new Date(hovered.startMs).toISOString(),
                undefined,
                timeZone,
              )}{' '}
              · {hovered.total} total ({hovered.error} err / {hovered.warn}{' '}
              warn)
            </span>
          ) : activeCategory !== 'all' ? (
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className="text-[#ffc2cd] hover:underline"
            >
              Show all lines
            </button>
          ) : null}
        </span>
      </div>

      <div
        className="mt-4 flex h-14 items-end gap-[3px]"
        onMouseLeave={() => setHoveredIndex(null)}
      >
        {buckets.map((bucket, idx) => {
          const empty = bucket.total === 0;
          const totalPct = empty
            ? 0
            : Math.max(8, Math.round((bucket.total / maxTotal) * 100));
          const errPct = bucket.total ? (bucket.error / bucket.total) * 100 : 0;
          const warnPct = bucket.total ? (bucket.warn / bucket.total) * 100 : 0;
          const otherPct = Math.max(0, 100 - errPct - warnPct);

          return (
            <div
              key={idx}
              onMouseEnter={() => setHoveredIndex(idx)}
              className={cn(
                'group flex h-full min-w-0 flex-1 items-end rounded-xs transition-opacity',
                hoveredIndex !== null && hoveredIndex !== idx && 'opacity-65',
              )}
              title={`${formatTime(new Date(bucket.startMs).toISOString(), timeZone)} — ${bucket.total} lines (${bucket.error} errors, ${bucket.warn} warnings, ${bucket.other} other)`}
            >
              {empty ? (
                <div className="h-[2px] w-full rounded-xs bg-foreground/[0.06]" />
              ) : (
                <div
                  style={{ height: `${totalPct}%` }}
                  className="flex w-full flex-col overflow-hidden rounded-[2px] bg-foreground/[0.04]"
                >
                  {bucket.error > 0 ? (
                    <div
                      style={{ height: `${errPct}%` }}
                      className={cn(
                        'w-full bg-[#f25a72] transition-opacity',
                        activeCategory !== 'all' &&
                          activeCategory !== 'error' &&
                          'opacity-25',
                      )}
                    />
                  ) : null}
                  {bucket.warn > 0 ? (
                    <div
                      style={{ height: `${warnPct}%` }}
                      className={cn(
                        'w-full bg-[#c88a96] transition-opacity',
                        activeCategory !== 'all' &&
                          activeCategory !== 'warn' &&
                          'opacity-25',
                      )}
                    />
                  ) : null}
                  {bucket.other > 0 ? (
                    <div
                      style={{ height: `${otherPct}%` }}
                      className={cn(
                        'w-full bg-zinc-500/70 transition-opacity',
                        activeCategory !== 'all' &&
                          activeCategory !== 'other' &&
                          'opacity-25',
                      )}
                    />
                  ) : null}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
        <span>{formatTime(startIso, timeZone)}</span>
        <span>{formatTime(endIso, timeZone)}</span>
      </div>
    </div>
  );
}

function LegendToggle({
  colorClass,
  count,
  label,
  active,
  dimmed,
  onClick,
}: {
  colorClass: string;
  count: number;
  label: string;
  active: boolean;
  dimmed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded px-1 py-0.5 font-mono text-xs transition-opacity hover:bg-foreground/[0.04]',
        dimmed && 'opacity-40',
        active && 'bg-foreground/[0.06] ring-1 ring-foreground/15',
      )}
    >
      <span className={cn('size-2 rounded-[2px]', colorClass)} aria-hidden />
      <span className="font-semibold text-foreground tabular-nums">
        {count.toLocaleString()}
      </span>
      <span className="text-muted-foreground">{label}</span>
    </button>
  );
}
