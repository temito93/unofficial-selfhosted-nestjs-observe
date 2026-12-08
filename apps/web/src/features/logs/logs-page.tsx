import {
  DebouncedInput,
  FilterBar,
  InputFilter,
  OptionFilter,
} from '@/components/data/filters';
import { ScopeControls } from '@/components/layout/scope-controls';
import { Page, PageHeader } from '@/components/page';
import {
  EmptyState,
  InlineSpinner,
  NoTelemetryHint,
} from '@/components/states';
import { Button } from '@/components/ui/button';
import { ProjectTitle } from '@/features/projects/project-title';
import { shortId } from '@/lib/format';
import { useScope, useTypedSearch } from '@/lib/scope-hooks';
import { useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { classifyLogCategory, type LogCategory } from './log-density';
import { LogDensityChart } from './log-density-chart';
import { LogStream } from './log-stream';
import { LOG_LEVELS, logsQueryOptions, type LogFilters } from './queries';
import { logsSearch } from './search';

const LEVEL_OPTIONS = LOG_LEVELS.map((level) => ({
  value: level,
  label: level.toUpperCase(),
}));

export function LogsPage() {
  const scope = useScope();
  const [filters, setSearch] = useTypedSearch(logsSearch);
  const [categoryFilter, setCategoryFilter] = useState<LogCategory>('all');
  const query = useSuspenseInfiniteQuery(logsQueryOptions(scope, filters));
  const logs = useMemo(
    () => query.data.pages.flatMap((page) => page.items),
    [query.data.pages],
  );

  const visibleLogs = useMemo(() => {
    if (categoryFilter === 'all') return logs;
    return logs.filter(
      (log) => classifyLogCategory(log.level) === categoryFilter,
    );
  }, [logs, categoryFilter]);

  const setFilter = useCallback(
    (patch: Partial<LogFilters>) => setSearch(patch),
    [setSearch],
  );
  const commitQuery = useCallback(
    (q: string) => setFilter({ q: q.trim() || undefined }),
    [setFilter],
  );
  const hasFilters = Object.values(filters).some(
    (value) => value !== undefined,
  );

  return (
    <Page>
      <PageHeader>
        <ProjectTitle subtitle="Every line your services wrote, tied to its trace.">
          Logs
        </ProjectTitle>
        <ScopeControls />
      </PageHeader>

      <div className="flex flex-col gap-3">
        <FilterBar>
          <OptionFilter
            label="Level"
            value={filters.level}
            options={LEVEL_OPTIONS}
            onChange={(level) => setFilter({ level })}
          />
          <InputFilter
            label="Context"
            value={filters.context}
            placeholder="e.g. OrdersController"
            onChange={(context) => setFilter({ context })}
          />
          <InputFilter
            label="Trace"
            value={filters.traceId}
            format={(v) => shortId(v, 12)}
            placeholder="Trace id"
            onChange={(traceId) => setFilter({ traceId })}
          />
        </FilterBar>

        <DebouncedInput
          key={`q:${filters.q ?? ''}`}
          value={filters.q ?? ''}
          onCommit={commitQuery}
          aria-label="Search log text"
          className="w-full sm:w-full"
        />

        {logs.length === 0 ? (
          <EmptyState
            title={
              hasFilters
                ? 'No logs match these filters'
                : 'No logs in this time range'
            }
          >
            {hasFilters ? null : (
              <>
                <p>
                  Logs are forwarded when the agent runs with log forwarding
                  enabled.
                </p>
                <NoTelemetryHint />
              </>
            )}
          </EmptyState>
        ) : (
          <LogStream
            logs={visibleLogs}
            highlightQuery={filters.q}
            header={
              <LogDensityChart
                logs={logs}
                activeCategory={categoryFilter}
                onSelectCategory={setCategoryFilter}
              />
            }
            footer={
              query.hasNextPage ? (
                <Button
                  variant="inverse"
                  size="sm"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                  className="rounded-full px-5 font-mono text-xs font-semibold tracking-wider uppercase"
                >
                  {query.isFetchingNextPage ? <InlineSpinner /> : null}
                  Load older logs
                </Button>
              ) : (
                <span className="font-mono text-xs text-muted-foreground uppercase">
                  {visibleLogs.length}{' '}
                  {visibleLogs.length === 1 ? 'line' : 'lines'} · End of results
                </span>
              )
            }
          />
        )}
      </div>
    </Page>
  );
}
