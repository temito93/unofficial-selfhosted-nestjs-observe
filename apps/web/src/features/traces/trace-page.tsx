import {
  ApplicationBadge,
  FrontendOriginBadge,
  JobStatusBadge,
  MethodBadge,
  StatusCodeBadge,
} from '@/components/data/badges';
import { IdChip } from '@/components/data/copy';
import { Duration, RoutePath } from '@/components/data/metric-cells';
import { RelativeTime } from '@/components/data/relative-time';
import { Page, PageHeader, PageSection } from '@/components/page';
import { CountBadge, Panel, PanelBody, PanelHeader } from '@/components/panel';
import { ScopedLink } from '@/components/scoped-link';
import { EmptyState } from '@/components/states';
import { TraceJourney } from '@/components/trace/trace-journey';
import { scopeTraceToFocus } from '@/components/trace/trace-journey-model';
import { TraceWaterfall } from '@/components/trace/trace-waterfall';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApplicationNames } from '@/features/applications/use-application-names';
import { LogStream } from '@/features/logs/log-stream';
import { ProjectTitle } from '@/features/projects/project-title';
import { VersionLink } from '@/features/releases/version-link';
import { paths } from '@/lib/paths';
import { useProjectRef } from '@/lib/scope-hooks';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { traceQueryOptions } from './queries';

/** Every execution and log line that carried one trace id. */
export function TracePage() {
  const project = useProjectRef();
  const { traceId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const focusLogId = searchParams.get('logId') ?? undefined;
  const focusExecutionId = searchParams.get('executionId') ?? undefined;
  const { data: trace } = useSuspenseQuery(traceQueryOptions(project, traceId));
  const names = useApplicationNames();

  const scopeKey = `${trace.traceId}:${focusExecutionId ?? ''}:${focusLogId ?? ''}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  const [scopeMode, setScopeMode] = useState<'focused' | 'full'>('focused');
  if (scopeKey !== prevScopeKey) {
    setPrevScopeKey(scopeKey);
    setScopeMode('focused');
  }

  const scoped = useMemo(
    () => scopeTraceToFocus(trace, { focusExecutionId, focusLogId }),
    [trace, focusExecutionId, focusLogId],
  );
  const activeTrace =
    scoped.hasSiblings && scopeMode === 'focused' ? scoped.trace : trace;

  const totalExecutions = trace.requests.length + trace.jobs.length;
  const activeExecutions =
    activeTrace.requests.length + activeTrace.jobs.length;

  return (
    <Page>
      <PageHeader>
        <ProjectTitle
          subtitle={
            <>
              {activeExecutions}{' '}
              {activeExecutions === 1 ? 'execution' : 'executions'} ·{' '}
              {activeTrace.logs.length}{' '}
              {activeTrace.logs.length === 1 ? 'log line' : 'log lines'}
            </>
          }
        >
          Trace
          <IdChip value={trace.traceId} length={20} className="text-sm" />
        </ProjectTitle>
      </PageHeader>

      {totalExecutions === 0 && trace.logs.length === 0 ? (
        <EmptyState title="Nothing recorded for this trace">
          The trace may be older than the retention window, or its data has not
          arrived yet.
        </EmptyState>
      ) : (
        <Tabs defaultValue="journey" className="gap-4">
          <TabsList>
            <TabsTrigger value="journey">Journey</TabsTrigger>
            <TabsTrigger value="waterfalls">
              Waterfalls ({activeExecutions})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="journey" className="mt-0">
            <Panel>
              <PanelHeader
                title="Request & Response Journey"
                aside={
                  activeTrace.browserRequests?.length ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        ...new Map(
                          activeTrace.browserRequests.map((o) => [
                            `${o.browserApplicationId}:${o.route}`,
                            o,
                          ]),
                        ).values(),
                      ]
                        .slice(0, 2)
                        .map((origin) => (
                          <FrontendOriginBadge
                            key={origin.spanId}
                            appName={origin.browserApplicationName}
                            route={origin.route}
                            to={paths.browserApp(
                              project,
                              origin.browserApplicationId,
                            )}
                          />
                        ))}
                    </div>
                  ) : undefined
                }
              />
              <PanelBody>
                <TraceJourney
                  trace={trace}
                  applicationNames={names}
                  focusLogId={focusLogId}
                  focusExecutionId={focusExecutionId}
                  scopeMode={scopeMode}
                  onScopeModeChange={setScopeMode}
                />
              </PanelBody>
            </Panel>
          </TabsContent>

          <TabsContent value="waterfalls" className="mt-0 flex flex-col gap-6">
            {activeTrace.requests.map((request) => (
              <Panel key={request.id}>
                <PanelHeader
                  title={
                    <ScopedLink
                      to={paths.request(project, request.id)}
                      className="inline-flex items-center gap-2 hover:underline"
                    >
                      <MethodBadge method={request.method} />
                      <RoutePath value={request.url ?? request.operationId} />
                    </ScopedLink>
                  }
                  aside={
                    <>
                      <StatusCodeBadge code={request.statusCode} />
                      <Duration ms={request.durationMs} />
                      <span className="text-sm text-muted-foreground">
                        <RelativeTime iso={request.calledAt} />
                      </span>
                    </>
                  }
                >
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    <ApplicationBadge
                      name={
                        names.get(request.applicationId) ?? request.serviceId
                      }
                    />
                    <span>request · {request.serviceId}</span>
                    {request.serviceVersion ? (
                      <>
                        <span>·</span>
                        <VersionLink version={request.serviceVersion} />
                      </>
                    ) : null}
                  </span>
                </PanelHeader>
                <PanelBody>
                  <TraceWaterfall
                    rootLabel={request.operationId}
                    durationMs={request.durationMs}
                    rootFailed={request.hasError}
                    spans={request.trace}
                  />
                </PanelBody>
              </Panel>
            ))}

            {activeTrace.jobs.map((job) => (
              <Panel key={job.id}>
                <PanelHeader
                  title={
                    <ScopedLink
                      to={paths.job(project, job.id)}
                      className="font-mono hover:underline"
                    >
                      {job.queue}/{job.name}
                    </ScopedLink>
                  }
                  aside={
                    <>
                      <JobStatusBadge status={job.status} />
                      <Duration ms={job.durationMs} />
                      <span className="text-sm text-muted-foreground">
                        <RelativeTime iso={job.calledAt} />
                      </span>
                    </>
                  }
                >
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
                    <ApplicationBadge
                      name={names.get(job.applicationId) ?? job.serviceId}
                    />
                    <span>
                      job #{job.jobId} · {job.serviceId}
                    </span>
                    {job.serviceVersion ? (
                      <>
                        <span>·</span>
                        <VersionLink version={job.serviceVersion} />
                      </>
                    ) : null}
                  </span>
                </PanelHeader>
                <PanelBody>
                  <TraceWaterfall
                    rootLabel={`${job.queue}/${job.name}`}
                    durationMs={job.durationMs}
                    rootFailed={job.status === 'failed'}
                    spans={job.trace}
                  />
                </PanelBody>
              </Panel>
            ))}
          </TabsContent>
        </Tabs>
      )}

      <PageSection
        title={
          <span className="inline-flex items-center gap-2">
            Correlated logs <CountBadge>{activeTrace.logs.length}</CountBadge>
          </span>
        }
      >
        {activeTrace.logs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No logs carry this trace ID.
          </p>
        ) : (
          <LogStream logs={activeTrace.logs} showTraceLinks={false} />
        )}
      </PageSection>
    </Page>
  );
}
