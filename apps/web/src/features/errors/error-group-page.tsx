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
        <ProjectTitle subtitle="What is failing, how often and since when.">
          Errors
        </ProjectTitle>
        <ScopeControls />
      </PageHeader>

      <div className="grid min-w-0 gap-6 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Details" />
          <PanelBody>
            <KeyValueList>
              <KeyValue label="Error" tone="error">
                {group.errorClass ?? 'Error'}
              </KeyValue>
              <KeyValue label="Message">{group.message}</KeyValue>
              <KeyValue label="Culprit">{group.culprit ?? '-'}</KeyValue>
              <KeyValue label="Source">
                <SourceBadge source={group.source} />
              </KeyValue>
              <KeyValue label="Application">
                {applicationName ?? group.serviceId}
              </KeyValue>
              <KeyValue label="Latest release">
                {group.serviceVersion ?? 'Not reported'}
              </KeyValue>
              <KeyValue label="First seen">
                <RelativeTime iso={group.firstSeenAt} variant="full" />
              </KeyValue>
              <KeyValue label="Last seen">
                <RelativeTime iso={group.lastSeenAt} variant="full" />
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
          <p className="text-xs leading-relaxed text-muted-foreground">
            Most recent occurrence
            {group.serviceVersion ? (
              <>
                {' · release '}
                <span className="font-mono text-foreground">
                  {group.serviceVersion}
                </span>
              </>
            ) : null}
            {' · instance '}
            <span className="font-mono text-foreground">{group.serviceId}</span>
            {' · '}
            <RelativeTime iso={group.lastSeenAt} />
            {samplePath ? (
              <>
                {' · '}
                <ScopedLink
                  to={samplePath}
                  className="text-primary hover:underline"
                >
                  View occurrence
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
                  <LinkRow key={occurrence.executionId}>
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
