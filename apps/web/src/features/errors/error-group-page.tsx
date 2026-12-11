import { ErrorStemChart } from '@/components/charts/bucket-charts';
import { SourceBadge } from '@/components/data/badges';
import { CodeBlock } from '@/components/data/code-block';
import { IdChip } from '@/components/data/copy';
import {
  LinkRow,
  stretchedLink,
  TableFrame,
} from '@/components/data/data-table';
import { KeyValue, KeyValueList } from '@/components/data/key-value';
import { RelativeTime } from '@/components/data/relative-time';
import { ScopeControls } from '@/components/layout/scope-controls';
import { Page, PageHeader, PageSection } from '@/components/page';
import {
  ChartRange,
  CountBadge,
  Panel,
  PanelBody,
  PanelHeader,
} from '@/components/panel';
import { ScopedLink } from '@/components/scoped-link';
import { CodeFrameList } from '@/components/trace/code-frames';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useApplicationNames } from '@/features/applications/use-application-names';
import { ProjectTitle } from '@/features/projects/project-title';
import type { TimeBucketDto } from '@/lib/api/generated/api';
import { describeCodeFrames } from '@/lib/code-frames';
import { formatCount } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useScope } from '@/lib/scope-hooks';
import { formatLongDate } from '@/lib/stats';
import { cn } from '@/lib/utils';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { CopyAgentPromptButton } from './copy-agent-prompt-button';
import { errorGroupQueryOptions } from './queries';

/** Occurrences per bucket: the group's timeline counts are its events. */
const pickCount = (bucket: TimeBucketDto) => bucket.count;

export function ErrorGroupPage() {
  const { errorId = '' } = useParams();
  const scope = useScope();
  const { data: group } = useSuspenseQuery(
    errorGroupQueryOptions(errorId, scope),
  );
  const names = useApplicationNames();
  const applicationName = names.get(group.applicationId) ?? null;
  const frames = describeCodeFrames(group.stack, group.codeFrames);
  const samplePath = group.sampleExecutionId
    ? group.source === 'request'
      ? paths.request(scope.project, group.sampleExecutionId)
      : paths.job(scope.project, group.sampleExecutionId)
    : null;

  return (
    <Page>
      <PageHeader>
        <ProjectTitle subtitle="Analytics and insights on errors within your project.">
          Errors
        </ProjectTitle>
        <ScopeControls />
      </PageHeader>

      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="This error">
            <SourceBadge source={group.source} />
          </PanelHeader>
          <PanelBody className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5 rounded-xl border border-[#ea2845]/30 bg-[#ea2845]/[0.05] px-4 py-3.5">
              <div className="font-mono text-base font-semibold text-[#f25a72]">
                {group.errorClass ?? 'Error'}
              </div>
              <p className="font-mono text-[13px] leading-relaxed break-words text-foreground/90">
                {group.message}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border bg-background/40 px-3.5 py-3">
                <div className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                  Occurrences
                </div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums">
                  {formatCount(group.count)}
                </div>
              </div>
              <div className="rounded-xl border bg-background/40 px-3.5 py-3">
                <div className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                  Latest release
                </div>
                <div className="mt-1 truncate font-mono text-sm font-medium">
                  {group.serviceVersion ?? 'Not reported'}
                </div>
              </div>
              <div className="rounded-xl border bg-background/40 px-3.5 py-3">
                <div className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                  First seen
                </div>
                <div className="mt-1 text-xs font-medium">
                  <RelativeTime iso={group.firstSeenAt} variant="full" />
                </div>
              </div>
              <div className="rounded-xl border bg-background/40 px-3.5 py-3">
                <div className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                  Last seen
                </div>
                <div className="mt-1 text-xs font-medium">
                  <RelativeTime iso={group.lastSeenAt} variant="full" />
                </div>
              </div>
            </div>

            <KeyValueList>
              <KeyValue label="Culprit">{group.culprit ?? '-'}</KeyValue>
              <KeyValue label="Application">
                {applicationName ?? group.serviceId}
              </KeyValue>
            </KeyValueList>
          </PanelBody>
        </Panel>
        <Panel>
          <PanelHeader title="Occurrences">
            <CountBadge>{formatCount(group.count)}</CountBadge>
          </PanelHeader>
          <PanelBody>
            <ErrorStemChart
              buckets={group.timeline}
              pick={pickCount}
              className="h-56"
            />
            {group.timeline.length > 0 ? (
              <ChartRange
                from={formatLongDate(group.timeline[0].t)}
                to={formatLongDate(group.timeline[group.timeline.length - 1].t)}
              />
            ) : null}
          </PanelBody>
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Code"
          aside={
            <CopyAgentPromptButton
              group={group}
              project={scope.project}
              applicationName={applicationName}
            />
          }
        />
        <PanelBody className="flex flex-col gap-4">
          <p className="font-mono text-xs leading-relaxed text-muted-foreground">
            Latest occurrence
            {group.serviceVersion ? (
              <>
                {' · release '}
                <span className="text-foreground">{group.serviceVersion}</span>
              </>
            ) : null}
            {' · instance '}
            <span className="text-foreground">{group.serviceId}</span>
            {' · '}
            <RelativeTime iso={group.lastSeenAt} />
            {samplePath ? (
              <>
                {' · '}
                <ScopedLink
                  to={samplePath}
                  className="text-[#ffc2cd] hover:underline"
                >
                  Open trace →
                </ScopedLink>
              </>
            ) : null}
            {group.sampleTraceId ? (
              <>
                {' '}
                <ScopedLink
                  to={paths.trace(scope.project, group.sampleTraceId)}
                  search={
                    group.sampleExecutionId
                      ? { executionId: group.sampleExecutionId }
                      : undefined
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[#ea2845] bg-[#ea2845] px-2 py-0.5 font-mono text-xs font-semibold text-white shadow-[0_0_12px_-3px_rgba(234,40,69,0.65)] transition-colors hover:bg-[#d61f3c]"
                >
                  View Journey →
                </ScopedLink>
              </>
            ) : null}
          </p>
          {frames.length > 0 ? (
            <CodeFrameList frames={frames} />
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
              No source code was captured for this occurrence. The agent
              attaches it when <code className="font-mono">sourceContext</code>{' '}
              is on and it can read the application's source files (or source
              maps with <code className="font-mono">sourcesContent</code>).
              {group.stack ? ' The stack trace below is still complete.' : ''}
            </p>
          )}
        </PanelBody>
      </Panel>

      {group.stack ? (
        <Panel>
          <PanelHeader title="Stack trace" />
          <PanelBody>
            <CodeBlock className="max-h-[32rem]">{group.stack}</CodeBlock>
          </PanelBody>
        </Panel>
      ) : null}

      <PageSection title="Recent occurrences" className="mt-4">
        {group.occurrences.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No occurrences in this time range.
          </p>
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Trace ID</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Instance</TableHead>
                  <TableHead className="text-right">Occurred</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {group.occurrences.map((occurrence) => (
                  <LinkRow
                    key={occurrence.executionId}
                    className="transition-[box-shadow,background-color] duration-150 hover:shadow-[inset_2px_0_0_#ea2845]"
                  >
                    <TableCell className="w-40">
                      <IdChip value={occurrence.traceId} />
                    </TableCell>
                    <TableCell>
                      <ScopedLink
                        to={
                          occurrence.source === 'request'
                            ? paths.request(
                                scope.project,
                                occurrence.executionId,
                              )
                            : paths.job(scope.project, occurrence.executionId)
                        }
                        className={cn(stretchedLink)}
                      >
                        <SourceBadge source={occurrence.source} />
                      </ScopedLink>
                    </TableCell>
                    <TableCell className="font-mono text-[13px]">
                      {occurrence.serviceId}
                    </TableCell>
                    <TableCell className="text-right text-sm whitespace-nowrap text-muted-foreground">
                      <RelativeTime iso={occurrence.occurredAt} />
                    </TableCell>
                  </LinkRow>
                ))}
              </TableBody>
            </Table>
          </TableFrame>
        )}
      </PageSection>
    </Page>
  );
}
