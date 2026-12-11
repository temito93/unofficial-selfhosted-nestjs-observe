import { Panel, PanelBody, PanelHeader } from '@/components/panel';
import { TraceJourney } from '@/components/trace/trace-journey';
import { TraceWaterfall } from '@/components/trace/trace-waterfall';
import { useApplicationNames } from '@/features/applications/use-application-names';
import { traceQueryOptions } from '@/features/traces/queries';
import type { TraceSpanDto } from '@/lib/api/generated/api';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

type TraceView = 'waterfall' | 'journey';

/**
 * Shared execution trace panel used on Request and Job detail pages: switches
 * cleanly between the single-execution Waterfall and the full distributed Journey.
 */
export function ExecutionTracePanel({
  project,
  traceId,
  executionId,
  rootLabel,
  durationMs,
  rootFailed,
  spans,
}: {
  project: string;
  traceId: string;
  executionId: string;
  rootLabel: string;
  durationMs: number;
  rootFailed: boolean;
  spans: TraceSpanDto[];
}) {
  const [view, setView] = useState<TraceView>('waterfall');
  const names = useApplicationNames();
  const { data: fullTrace, isLoading } = useQuery({
    ...traceQueryOptions(project, traceId),
    enabled: view === 'journey',
  });

  return (
    <Panel>
      <PanelHeader
        title={view === 'journey' ? 'Request & Response Journey' : 'Waterfall'}
        aside={
          <div
            role="tablist"
            aria-label="Trace view"
            className="inline-flex rounded-full border bg-background p-0.5 text-xs"
          >
            {(['waterfall', 'journey'] as const).map((tab) => {
              const active = view === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(tab)}
                  className={cn(
                    'rounded-full px-3 py-1 font-medium capitalize transition-colors',
                    tab === 'journey'
                      ? active
                        ? 'bg-[#ea2845] font-semibold text-white shadow-[0_0_12px_-3px_rgba(234,40,69,0.65)]'
                        : 'text-[#f25a72] hover:bg-[#ea2845]/10'
                      : active
                        ? 'bg-secondary font-semibold text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        }
      />
      <PanelBody>
        {view === 'waterfall' ? (
          <TraceWaterfall
            rootLabel={rootLabel}
            durationMs={durationMs}
            rootFailed={rootFailed}
            spans={spans}
          />
        ) : isLoading || !fullTrace ? (
          <p className="py-8 text-center font-mono text-xs text-muted-foreground">
            Loading distributed journey…
          </p>
        ) : (
          <TraceJourney
            trace={fullTrace}
            applicationNames={names}
            focusExecutionId={executionId}
          />
        )}
      </PanelBody>
    </Panel>
  );
}
