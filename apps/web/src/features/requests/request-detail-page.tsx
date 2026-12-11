import {
  ApplicationBadge,
  FrontendOriginBadge,
  MethodBadge,
  StatusCodeBadge,
} from '@/components/data/badges';
import { CallComparison } from '@/components/data/call-comparison';
import { JsonBlock } from '@/components/data/code-block';
import { IdChip } from '@/components/data/copy';
import {
  KeyValue,
  KeyValueList,
  RecordList,
} from '@/components/data/key-value';
import { RoutePath } from '@/components/data/metric-cells';
import { RelativeTime } from '@/components/data/relative-time';
import { Page, PageActions, PageHeader } from '@/components/page';
import { Panel, PanelBody, PanelHeader } from '@/components/panel';
import { ScopedLink } from '@/components/scoped-link';
import { ErrorPanel } from '@/components/trace/error-panel';
import { ExecutionTracePanel } from '@/components/trace/execution-trace-panel';
import { Button } from '@/components/ui/button';
import { useApplicationNames } from '@/features/applications/use-application-names';
import { useLiveHold } from '@/features/live/live-context';
import { ProjectTitle } from '@/features/projects/project-title';
import { VersionLink } from '@/features/releases/version-link';
import { formatDuration } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useScope } from '@/lib/scope-hooks';
import { windowPhrase } from '@/lib/time-window';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { GitBranchIcon, SquareTerminalIcon } from 'lucide-react';
import { useParams } from 'react-router';
import { operationsQueryOptions, requestDetailQueryOptions } from './queries';

export function RequestDetailPage() {
  const scope = useScope();
  const { requestId = '' } = useParams();
  useLiveHold();
  const { data: request } = useSuspenseQuery(
    requestDetailQueryOptions(scope.project, requestId),
  );
  const names = useApplicationNames();
  // Optional context: the same operation's stats over the current range.
  const { data: operations } = useQuery(operationsQueryOptions(scope));
  const stats = operations?.find(
    (op) =>
      op.operationId === request.operationId && op.method === request.method,
  );
  const tagCount = Object.keys(request.tags).length;
  const serviceName = names.get(request.applicationId) ?? request.serviceId;

  return (
    <Page>
      <PageHeader>
        <ProjectTitle subtitle="Throughput, latency and failures per operation.">
          <span className="inline-flex flex-wrap items-center gap-2.5">
            <span>Requests</span>
            <ApplicationBadge name={serviceName} />
          </span>
        </ProjectTitle>
        <PageActions>
          <Button
            variant="outline"
            size="xl"
            asChild
            className="border-[#ea2845] bg-[#ea2845] font-semibold text-white shadow-[0_0_16px_-4px_rgba(234,40,69,0.65)] hover:border-[#d61f3c] hover:bg-[#d61f3c] hover:text-white"
          >
            <ScopedLink
              to={paths.trace(scope.project, request.traceId)}
              search={{ executionId: request.id }}
            >
              <GitBranchIcon /> View Journey
            </ScopedLink>
          </Button>
          <Button variant="outline" size="xl" asChild>
            <ScopedLink
              to={paths.logs(scope.project)}
              search={{ traceId: request.traceId }}
            >
              <SquareTerminalIcon /> View logs
            </ScopedLink>
          </Button>
        </PageActions>
      </PageHeader>

      <Panel>
        <PanelHeader title="Details" />
        <PanelBody>
          <KeyValueList>
            <KeyValue label="Trace ID">
              <ScopedLink
                to={paths.trace(scope.project, request.traceId)}
                className="relative hover:underline"
              >
                <IdChip value={request.traceId} length={16} />
              </ScopedLink>
            </KeyValue>
            <KeyValue label="Operation">
              <MethodBadge method={request.method} />
              <RoutePath value={request.url ?? request.operationId} />
            </KeyValue>
            <KeyValue label="Service">
              <ApplicationBadge name={serviceName} />
            </KeyValue>
            {request.browserOrigin ? (
              <KeyValue label="Frontend page">
                <FrontendOriginBadge
                  appName={request.browserOrigin.browserApplicationName}
                  route={request.browserOrigin.route}
                  to={paths.browserApp(
                    scope.project,
                    request.browserOrigin.browserApplicationId,
                  )}
                />
              </KeyValue>
            ) : null}
            <KeyValue label="Duration">
              {formatDuration(request.durationMs)}
            </KeyValue>
            <KeyValue label="Status code">
              <StatusCodeBadge code={request.statusCode} />
            </KeyValue>
            {request.error ? (
              <KeyValue label="Error" tone="error">
                {request.error.cls ? `${request.error.cls}: ` : ''}
                {request.error.message}
              </KeyValue>
            ) : null}
            <KeyValue label="User">
              {request.userId ? (
                <ScopedLink
                  to={paths.user(scope.project, request.userId)}
                  className="hover:underline"
                >
                  {request.userId}
                </ScopedLink>
              ) : (
                '-'
              )}
            </KeyValue>
            <KeyValue label="Protocol">
              {request.protocol.toUpperCase()}
            </KeyValue>
            <KeyValue label="Application">{serviceName}</KeyValue>
            <KeyValue label="Instance">{request.serviceId}</KeyValue>
            <KeyValue label="Version">
              <VersionLink version={request.serviceVersion} />
            </KeyValue>
            <KeyValue label="Called at">
              <RelativeTime iso={request.calledAt} variant="full" />
            </KeyValue>
            <KeyValue label="Tags">
              {tagCount > 0 ? `${tagCount} captured` : '-'}
            </KeyValue>
            <KeyValue label="Request">
              {request.request ? 'captured' : 'Not captured'}
            </KeyValue>
          </KeyValueList>
        </PanelBody>
      </Panel>

      {request.error ? <ErrorPanel error={request.error} /> : null}

      <ExecutionTracePanel
        project={scope.project}
        traceId={request.traceId}
        executionId={request.id}
        rootLabel={request.operationId}
        durationMs={request.durationMs}
        rootFailed={request.hasError}
        spans={request.trace}
      />

      {stats ? (
        <CallComparison
          durationMs={request.durationMs}
          avg={stats.latency.avg}
          p95={stats.latency.p95}
          count={stats.count}
          rangePhrase={windowPhrase(scope)}
        />
      ) : null}

      {tagCount > 0 ? (
        <Panel>
          <PanelHeader title="Tags" />
          <PanelBody>
            <RecordList record={request.tags} />
          </PanelBody>
        </Panel>
      ) : null}

      {request.request ? (
        <Panel>
          <PanelHeader title="Captured request" />
          <PanelBody>
            <JsonBlock value={request.request} />
          </PanelBody>
        </Panel>
      ) : null}
    </Page>
  );
}
