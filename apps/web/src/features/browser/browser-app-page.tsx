import {
  ApplicationBadge,
  MethodBadge,
  StatusCodeBadge,
} from '@/components/data/badges';
import { MessageRow, NumCell, TableFrame } from '@/components/data/data-table';
import { RelativeTime } from '@/components/data/relative-time';
import { Page, PageActions, PageHeader } from '@/components/page';
import { Panel, PanelBody, PanelHeader } from '@/components/panel';
import { ScopedLink } from '@/components/scoped-link';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ProjectTitle } from '@/features/projects/project-title';
import type {
  BrowserErrorGroupDto,
  BrowserVitalsDto,
} from '@/lib/api/generated/api';
import { formatCount, formatDuration } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useProjectRef } from '@/lib/scope-hooks';
import { cn } from '@/lib/utils';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowUpRightIcon, GitBranchIcon, XIcon } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import {
  BROWSER_WINDOWS,
  DEFAULT_BROWSER_HOURS,
  browserAppQueryOptions,
  browserErrorsQueryOptions,
  browserOverviewQueryOptions,
  browserRequestsQueryOptions,
  browserRoutesQueryOptions,
} from './queries';
import { formatVital, rateVital, type VitalName } from './vitals';

const VITALS: Array<{ name: VitalName; label: string }> = [
  { name: 'lcpMs', label: 'LCP' },
  { name: 'inpMs', label: 'INP' },
  { name: 'cls', label: 'CLS' },
  { name: 'fcpMs', label: 'FCP' },
  { name: 'ttfbMs', label: 'TTFB' },
];

const RATING_CLASS = {
  good: 'text-emerald-500',
  'needs-improvement': 'text-amber-500',
  poor: 'text-red-500',
} as const;

const HTTP_METHODS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

function splitRequestName(name: string): {
  method: string | null;
  path: string;
} {
  const spaceAt = name.indexOf(' ');
  if (spaceAt > 0) {
    const candidate = name.slice(0, spaceAt).toUpperCase();
    if (HTTP_METHODS.has(candidate)) {
      return { method: candidate, path: name.slice(spaceAt + 1) };
    }
  }
  return { method: null, path: name };
}

function Vital({
  name,
  vitals,
}: {
  name: VitalName;
  vitals: BrowserVitalsDto;
}) {
  const value = vitals[name];
  const rating = rateVital(name, value);
  return (
    <span
      className={cn('font-mono tabular-nums', rating && RATING_CLASS[rating])}
    >
      {formatVital(name, value)}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
        {label}
      </span>
      <span className="text-2xl font-semibold">{value}</span>
    </div>
  );
}

function Frames({ group }: { group: BrowserErrorGroupDto }) {
  if (!group.frames.length)
    return <p className="text-sm text-muted-foreground">No stack frames.</p>;
  return (
    <ol className="flex flex-col gap-1 font-mono text-xs">
      {group.frames.map((frame, index) => (
        <li key={index}>
          <span className="text-foreground">{frame.fn}</span>{' '}
          <span className="text-muted-foreground">
            {frame.path}:{frame.line}:{frame.column}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** One browser app: Web Vitals, routes, errors and its requests joined to backend traces. */
export function BrowserAppPage() {
  const project = useProjectRef();
  const appId = useParams().appId ?? '';
  const [hours, setHours] = useState<number>(DEFAULT_BROWSER_HOURS);
  const [failedOnly, setFailedOnly] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState<string | undefined>();
  const [openGroup, setOpenGroup] = useState<string>();
  const { data: app } = useSuspenseQuery(
    browserAppQueryOptions(project, appId),
  );
  const overview = useQuery(browserOverviewQueryOptions(project, appId, hours));
  const routes = useQuery(browserRoutesQueryOptions(project, appId, hours));
  const errors = useQuery(browserErrorsQueryOptions(project, appId, hours));
  const requests = useQuery(
    browserRequestsQueryOptions(project, appId, hours, failedOnly),
  );

  const visibleErrors = (errors.data ?? []).filter(
    (group) => !selectedRoute || group.route === selectedRoute,
  );
  const visibleRequests = (requests.data ?? []).filter(
    (req) => !selectedRoute || req.route === selectedRoute,
  );

  return (
    <Page>
      <PageHeader>
        <ProjectTitle
          eyebrow={
            <ScopedLink to={paths.browser(project)} className="hover:underline">
              Browser apps
            </ScopedLink>
          }
          subtitle={`Allowed origins: ${app.allowedOrigins.join(', ') || 'none'} · kept ${app.retentionDays} days`}
        >
          <span className="inline-flex flex-wrap items-center gap-2.5">
            <span>{app.name}</span>
            <ApplicationBadge name={app.allowedOrigins[0] ?? 'browser'} />
          </span>
        </ProjectTitle>
        <PageActions>
          <div className="flex flex-wrap items-center gap-2">
            {selectedRoute ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedRoute(undefined)}
                className="gap-1.5 font-mono text-xs"
              >
                <span>Route: {selectedRoute}</span>
                <XIcon className="size-3.5" />
              </Button>
            ) : null}
            <div className="flex gap-1" role="group" aria-label="Time window">
              {BROWSER_WINDOWS.map((window) => (
                <Button
                  key={window.value}
                  size="sm"
                  variant={hours === window.value ? 'inverse' : 'outline'}
                  aria-pressed={hours === window.value}
                  onClick={() => setHours(window.value)}
                >
                  {window.label}
                </Button>
              ))}
            </div>
          </div>
        </PageActions>
      </PageHeader>

      <Panel>
        <PanelHeader title="Overview (p75 Web Vitals)" />
        <PanelBody className="grid grid-cols-2 gap-6 md:grid-cols-5">
          <Stat label="Views" value={formatCount(overview.data?.views ?? 0)} />
          <Stat
            label="Sessions"
            value={formatCount(overview.data?.sessions ?? 0)}
          />
          <Stat
            label="Errors"
            value={formatCount(overview.data?.errors ?? 0)}
          />
          <Stat
            label="Requests"
            value={formatCount(overview.data?.requests ?? 0)}
          />
          <Stat
            label="Failed requests"
            value={formatCount(overview.data?.failedRequests ?? 0)}
          />
          {overview.data
            ? VITALS.map((vital) => (
                <Stat
                  key={vital.name}
                  label={vital.label}
                  value={
                    <Vital name={vital.name} vitals={overview.data.vitals} />
                  }
                />
              ))
            : null}
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <span>Routes</span>
              <ApplicationBadge name={app.name} />
            </span>
          }
          aside={
            <span className="text-xs text-muted-foreground">
              Click a route to filter errors and requests
            </span>
          }
        />
        <TableFrame className="rounded-none border-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Route</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Errors</TableHead>
                {VITALS.map((vital) => (
                  <TableHead key={vital.name} className="text-right">
                    {vital.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(routes.data ?? []).map((route) => {
                const isSelected = selectedRoute === route.route;
                return (
                  <TableRow
                    key={route.route}
                    className={cn(
                      'cursor-pointer transition-colors hover:bg-muted/30',
                      isSelected && 'bg-[#ea2845]/[0.08]',
                    )}
                    onClick={() =>
                      setSelectedRoute((current) =>
                        current === route.route ? undefined : route.route,
                      )
                    }
                  >
                    <TableCell className="font-mono text-xs">
                      <span className="inline-flex items-center gap-2">
                        <span>{route.route}</span>
                        {isSelected ? (
                          <span className="rounded bg-[#ea2845]/20 px-1.5 py-0.5 text-[10px] text-[#f25a72] uppercase">
                            filtered
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                    <NumCell>{formatCount(route.views)}</NumCell>
                    <NumCell>{formatCount(route.errors)}</NumCell>
                    {VITALS.map((vital) => (
                      <NumCell key={vital.name}>
                        <Vital name={vital.name} vitals={route.vitals} />
                      </NumCell>
                    ))}
                  </TableRow>
                );
              })}
              {routes.data?.length === 0 ? (
                <MessageRow colSpan={7}>No views in this window</MessageRow>
              ) : null}
            </TableBody>
          </Table>
        </TableFrame>
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <span>Errors</span>
              <ApplicationBadge name={app.name} />
              {selectedRoute ? (
                <span className="font-mono text-xs text-[#f25a72]">
                  {selectedRoute}
                </span>
              ) : null}
            </span>
          }
        />
        <TableFrame className="rounded-none border-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Error</TableHead>
                <TableHead>Route</TableHead>
                <TableHead>Release</TableHead>
                <TableHead className="text-right">Count</TableHead>
                <TableHead className="text-right">Sessions</TableHead>
                <TableHead>Last seen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleErrors.map((group) => (
                <Fragment key={group.fingerprint}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() =>
                      setOpenGroup((open) =>
                        open === group.fingerprint
                          ? undefined
                          : group.fingerprint,
                      )
                    }
                  >
                    <TableCell>
                      <span className="font-medium">{group.className}</span>{' '}
                      <span className="text-muted-foreground">
                        {group.message}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <ApplicationBadge name={app.name} />
                        <span>{group.route ?? '—'}</span>
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {group.release ?? '—'}
                    </TableCell>
                    <NumCell>{formatCount(group.count)}</NumCell>
                    <NumCell>{formatCount(group.sessions)}</NumCell>
                    <TableCell>
                      <RelativeTime iso={group.lastSeenAt} />
                    </TableCell>
                  </TableRow>
                  {openGroup === group.fingerprint ? (
                    <TableRow>
                      <TableCell colSpan={6} className="bg-muted/30">
                        <Frames group={group} />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              ))}
              {visibleErrors.length === 0 ? (
                <MessageRow colSpan={6}>
                  {selectedRoute
                    ? `No errors for ${selectedRoute} in this window`
                    : 'No errors in this window'}
                </MessageRow>
              ) : null}
            </TableBody>
          </Table>
        </TableFrame>
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <span>Requests</span>
              <ApplicationBadge name={app.name} />
              {selectedRoute ? (
                <span className="font-mono text-xs text-[#f25a72]">
                  {selectedRoute}
                </span>
              ) : null}
            </span>
          }
          aside={
            <Button
              size="sm"
              variant={failedOnly ? 'inverse' : 'outline'}
              aria-pressed={failedOnly}
              onClick={() => setFailedOnly((value) => !value)}
            >
              Failed only
            </Button>
          }
        />
        <TableFrame className="rounded-none border-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Frontend page</TableHead>
                <TableHead>Backend endpoint</TableHead>
                <TableHead className="text-right">Status</TableHead>
                <TableHead className="text-right">Duration</TableHead>
                <TableHead>Backend trace</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleRequests.map((request) => {
                const { method, path } = splitRequestName(request.name);
                return (
                  <TableRow key={request.spanId}>
                    <TableCell className="font-mono text-xs text-foreground">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <ApplicationBadge name={app.name} />
                        <span>{request.route}</span>
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground/60" aria-hidden>
                          →
                        </span>
                        <MethodBadge method={method} />
                        <span>{path}</span>
                        {request.host ? (
                          <span className="text-muted-foreground">
                            {request.host}
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                    <NumCell>
                      <StatusCodeBadge code={request.statusCode || null} />
                    </NumCell>
                    <NumCell>{formatDuration(request.durationMs)}</NumCell>
                    <TableCell className="text-xs">
                      {request.backend ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <ScopedLink
                            to={paths.request(
                              project,
                              request.backend.requestId,
                            )}
                            className="inline-flex items-center gap-1 font-mono text-primary hover:underline"
                          >
                            <span>
                              {request.backend.applicationName} ·{' '}
                              {request.backend.statusCode ?? '—'} ·{' '}
                              {formatDuration(request.backend.durationMs)}
                            </span>
                            <ArrowUpRightIcon className="size-3" />
                          </ScopedLink>
                          <ScopedLink
                            to={paths.trace(project, request.traceId)}
                            search={{ executionId: request.backend.requestId }}
                            className="inline-flex items-center gap-1 rounded border border-[#ea2845] bg-[#ea2845] px-2 py-0.5 font-mono text-[11px] font-semibold text-white shadow-[0_0_12px_-4px_rgba(234,40,69,0.6)] hover:bg-[#d61f3c]"
                          >
                            <GitBranchIcon className="size-3" />
                            <span>View Journey</span>
                          </ScopedLink>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          {request.propagated ? 'not found' : 'no traceparent'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <RelativeTime iso={request.startedAt} />
                    </TableCell>
                  </TableRow>
                );
              })}
              {visibleRequests.length === 0 ? (
                <MessageRow colSpan={6}>
                  {selectedRoute
                    ? `No requests for ${selectedRoute} in this window`
                    : 'No requests in this window'}
                </MessageRow>
              ) : null}
            </TableBody>
          </Table>
        </TableFrame>
      </Panel>
    </Page>
  );
}
