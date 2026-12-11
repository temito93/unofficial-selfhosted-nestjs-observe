import {
  ApplicationBadge,
  ApplicationBadgeList,
  JobStatusBadge,
  resolveApplicationNames,
} from '@/components/data/badges';
import { IdChip } from '@/components/data/copy';
import {
  LinkRow,
  MessageRow,
  NumCell,
  stretchedLink,
  TableFrame,
} from '@/components/data/data-table';
import {
  DebouncedInput,
  FilterBar,
  InputFilter,
  OptionFilter,
} from '@/components/data/filters';
import { LoadMore } from '@/components/data/load-more';
import {
  DottedName,
  Duration,
  DurationPill,
  FailureRate,
  SLOW_DURATION_MS,
} from '@/components/data/metric-cells';
import { RelativeTime } from '@/components/data/relative-time';
import { SortableHead } from '@/components/data/sort';
import {
  useSortedRows,
  type SortAccessors,
} from '@/components/data/use-sorted-rows';
import { ScopeControls } from '@/components/layout/scope-controls';
import { Page, PageHeader, PanelGrid } from '@/components/page';
import { ScopedLink } from '@/components/scoped-link';
import { EmptyState, NoTelemetryHint } from '@/components/states';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApplicationNames } from '@/features/applications/use-application-names';
import {
  JobsDurationPanel,
  JobsPanel,
} from '@/features/overview/overview-panels';
import { overviewQueryOptions } from '@/features/overview/queries';
import { usePreviousOverview } from '@/features/overview/use-previous-overview';
import { ProjectTitle } from '@/features/projects/project-title';
import { useReleaseMarkers } from '@/features/releases/use-release-markers';
import type { JobStatsDto } from '@/lib/api/generated/api';
import { formatCount } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useScope } from '@/lib/scope-hooks';
import { cn } from '@/lib/utils';
import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { Suspense, useMemo, useState } from 'react';
import { jobListQueryOptions, jobStatsQueryOptions } from './queries';

type SortKey =
  'name' | 'service' | 'duration' | 'failureRate' | 'count' | 'lastSeenAt';

const accessors: SortAccessors<JobStatsDto, SortKey> = {
  name: (row) => `${row.name}/${row.queue}`,
  service: (row) => row.applicationIds.join(','),
  duration: (row) => row.latency.p95,
  failureRate: (row) => row.failureRate,
  count: (row) => row.count,
  lastSeenAt: (row) => Date.parse(row.lastSeenAt) || 0,
};

/** Client-side filters over the aggregated job groups. */
interface JobGroupFilters {
  queue?: string;
  minP95?: string;
  minFailureRate?: string;
  failedOnly?: boolean;
  q: string;
}

type JobsTab = 'groups' | 'failed';

export function JobStatsPage() {
  const scope = useScope();
  const names = useApplicationNames();
  const { data: overview } = useSuspenseQuery(overviewQueryOptions(scope));
  const previous = usePreviousOverview(scope);
  const markers = useReleaseMarkers(scope);
  const { data } = useSuspenseQuery(jobStatsQueryOptions(scope));
  const [tab, setTab] = useState<JobsTab>('groups');
  const [filters, setFilters] = useState<JobGroupFilters>({ q: '' });
  const patch = (next: Partial<JobGroupFilters>) =>
    setFilters((current) => ({ ...current, ...next }));

  const accessorsWithNames = useMemo<SortAccessors<JobStatsDto, SortKey>>(
    () => ({
      ...accessors,
      service: (row) =>
        resolveApplicationNames(row.applicationIds ?? [], names).join(', '),
    }),
    [names],
  );

  const queues = useMemo(
    () =>
      [...new Set(data.map((row) => row.queue))]
        .toSorted()
        .map((queue) => ({ value: queue, label: queue })),
    [data],
  );
  const filtered = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    const minP95 = Number(filters.minP95);
    const minRate = Number(filters.minFailureRate) / 100;
    return data.filter(
      (row) =>
        (!needle ||
          `${row.queue} ${row.name}`.toLowerCase().includes(needle)) &&
        (!filters.queue || row.queue === filters.queue) &&
        (!filters.failedOnly || row.failureRate > 0) &&
        (!filters.minP95 || row.latency.p95 >= minP95) &&
        (!filters.minFailureRate || row.failureRate >= minRate),
    );
  }, [data, filters]);
  const { sorted, sort, toggle } = useSortedRows(filtered, accessorsWithNames, {
    key: 'count',
    direction: 'desc',
  });
  const failedCount = overview.jobs.failed;

  return (
    <Page>
      <PageHeader>
        <ProjectTitle subtitle="Queue and cron runs: duration, wait time and failures.">
          Jobs
        </ProjectTitle>
        <ScopeControls />
      </PageHeader>

      <PanelGrid>
        <JobsPanel
          overview={overview}
          previous={previous}
          layout="header"
          markers={markers}
        />
        <JobsDurationPanel
          overview={overview}
          previous={previous}
          layout="header"
          markers={markers}
        />
      </PanelGrid>

      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as JobsTab)}
        className="mt-4 gap-3"
      >
        <TabsList>
          <TabsTrigger value="groups">Jobs</TabsTrigger>
          <TabsTrigger value="failed" className="gap-2">
            <span>Failed runs</span>
            {failedCount > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-[#ea2845]/45 bg-[#ea2845]/15 px-1.5 font-mono text-[10px] font-semibold text-[#f25a72] tabular-nums">
                {formatCount(failedCount)}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="groups" className="mt-0 flex flex-col gap-3">
          <FilterBar
            aside={
              <DebouncedInput
                value={filters.q}
                onCommit={(q) => patch({ q })}
                aria-label="Search jobs"
              />
            }
          >
            <OptionFilter
              label="Queue name"
              value={filters.queue}
              options={queues}
              onChange={(queue) => patch({ queue })}
            />
            <InputFilter
              label="P95"
              value={filters.minP95}
              format={(v) => `≥ ${v} ms`}
              placeholder="Minimum p95 in ms"
              inputMode="numeric"
              onChange={(minP95) => patch({ minP95 })}
            />
            <InputFilter
              label="Failure rate"
              value={filters.minFailureRate}
              format={(v) => `≥ ${v}%`}
              placeholder="Minimum failure rate in %"
              inputMode="numeric"
              onChange={(minFailureRate) => patch({ minFailureRate })}
            />
            <button
              type="button"
              aria-pressed={Boolean(filters.failedOnly)}
              onClick={() => patch({ failedOnly: !filters.failedOnly })}
              className={cn(
                'inline-flex h-8 items-center rounded-full border px-3 font-mono text-[11px] font-semibold tracking-wider uppercase transition-colors',
                filters.failedOnly
                  ? 'border-[#ea2845]/60 bg-[#ea2845]/15 text-[#f25a72]'
                  : 'border-border bg-background/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground',
              )}
            >
              Failed only
            </button>
          </FilterBar>

          {data.length === 0 ? (
            <EmptyState title="No jobs in this time range">
              <NoTelemetryHint />
            </EmptyState>
          ) : (
            <TableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableHead sortKey="name" sort={sort} onToggle={toggle}>
                      Name
                    </SortableHead>
                    <SortableHead
                      sortKey="service"
                      sort={sort}
                      onToggle={toggle}
                    >
                      Service
                    </SortableHead>
                    <SortableHead
                      sortKey="duration"
                      sort={sort}
                      onToggle={toggle}
                    >
                      Duration
                    </SortableHead>
                    <SortableHead
                      sortKey="failureRate"
                      sort={sort}
                      onToggle={toggle}
                    >
                      Failure rate
                    </SortableHead>
                    <SortableHead
                      sortKey="count"
                      sort={sort}
                      onToggle={toggle}
                      className="text-right"
                    >
                      Invocations
                    </SortableHead>
                    <SortableHead
                      sortKey="lastSeenAt"
                      sort={sort}
                      onToggle={toggle}
                      className="text-right"
                    >
                      Last run
                    </SortableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.map((row) => (
                    <LinkRow key={`${row.queue}/${row.name}`}>
                      <TableCell className="h-16!">
                        <ScopedLink
                          to={paths.jobGroup(scope.project)}
                          search={{ queue: row.queue, name: row.name }}
                          className={cn(stretchedLink, 'flex flex-col gap-0.5')}
                        >
                          <DottedName value={row.name} />
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {row.queue}
                          </span>
                        </ScopedLink>
                      </TableCell>
                      <TableCell>
                        <ApplicationBadgeList
                          ids={row.applicationIds ?? []}
                          names={names}
                        />
                      </TableCell>
                      <TableCell>
                        <DurationPill
                          avg={row.latency.avg}
                          p95={row.latency.p95}
                        />
                      </TableCell>
                      <TableCell>
                        <FailureRate rate={row.failureRate} />
                      </TableCell>
                      <NumCell>{formatCount(row.count)}</NumCell>
                      <TableCell className="text-right text-sm whitespace-nowrap text-muted-foreground">
                        <RelativeTime iso={row.lastSeenAt} />
                      </TableCell>
                    </LinkRow>
                  ))}
                  {sorted.length === 0 ? (
                    <MessageRow colSpan={6}>
                      No job matches these filters.
                    </MessageRow>
                  ) : null}
                </TableBody>
              </Table>
            </TableFrame>
          )}
        </TabsContent>

        <TabsContent value="failed" className="mt-0">
          {tab === 'failed' ? (
            <Suspense
              fallback={
                <div className="rounded-2xl border bg-card px-4 py-8 text-center font-mono text-xs text-muted-foreground">
                  Loading failed jobs...
                </div>
              }
            >
              <FailedRunsTable />
            </Suspense>
          ) : null}
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function FailedRunsTable() {
  const scope = useScope();
  const names = useApplicationNames();
  const query = useSuspenseInfiniteQuery(
    jobListQueryOptions(scope, { status: 'failed' }),
  );
  const rows = query.data.pages.flatMap((page) => page.items);

  if (rows.length === 0) {
    return <EmptyState title="No failed jobs in this time range" />;
  }

  return (
    <TableFrame
      footer={
        <LoadMore
          shown={rows.length}
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        />
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Job</TableHead>
            <TableHead>Service</TableHead>
            <TableHead>Trace ID</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Duration</TableHead>
            <TableHead>Attempts</TableHead>
            <TableHead className="text-right">Started at</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((job) => {
            const slow = (job.durationMs ?? 0) >= SLOW_DURATION_MS;
            return (
              <LinkRow
                key={job.id}
                className={cn(slow && 'bg-[#ea2845]/[0.04]')}
              >
                <TableCell className="h-16!">
                  <ScopedLink
                    to={paths.job(scope.project, job.id)}
                    className={cn(stretchedLink, 'flex flex-col gap-0.5')}
                  >
                    <DottedName value={job.name} />
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {job.queue} · #{job.jobId ?? job.id.slice(0, 8)}
                    </span>
                  </ScopedLink>
                </TableCell>
                <TableCell>
                  <ApplicationBadge
                    name={names.get(job.applicationId) ?? job.serviceId}
                  />
                </TableCell>
                <TableCell className="w-40">
                  <IdChip value={job.traceId} />
                </TableCell>
                <TableCell>
                  <JobStatusBadge status={job.status} />
                </TableCell>
                <TableCell>
                  <Duration ms={job.durationMs} highlightSlow />
                </TableCell>
                <TableCell className="font-mono text-[13px]">
                  {job.attemptsMade ?? '–'}
                  {job.maxAttempts ? ` / ${job.maxAttempts}` : ''}
                </TableCell>
                <TableCell className="text-right text-sm whitespace-nowrap text-muted-foreground">
                  <RelativeTime iso={job.calledAt} />
                </TableCell>
              </LinkRow>
            );
          })}
        </TableBody>
      </Table>
    </TableFrame>
  );
}
