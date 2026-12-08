import { KeyValue, KeyValueList } from '@/components/data/key-value';
import { ScopeControls } from '@/components/layout/scope-controls';
import { Page, PageHeader } from '@/components/page';
import { Panel, PanelBody } from '@/components/panel';
import { ScopedLink } from '@/components/scoped-link';
import { EmptyState, NoTelemetryHint } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ProjectTitle } from '@/features/projects/project-title';
import type { MapDto, MapNodeDto, MapNodeKind } from '@/lib/api/generated/api';
import { formatCount, formatDuration, formatRate } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useScope } from '@/lib/scope-hooks';
import { cn } from '@/lib/utils';
import { useSuspenseQuery } from '@tanstack/react-query';
import {
  ArrowRightIcon,
  Maximize2Icon,
  MinusIcon,
  PlusIcon,
} from 'lucide-react';
import { useState } from 'react';
import { MapGraph } from './map-graph';
import { MapLegend } from './map-legend';
import {
  healthOf,
  NODE_ICONS,
  NODE_KIND_LABELS,
  showsErrorBadge,
} from './map-style';
import { mapQueryOptions } from './queries';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.15;

function destinationForKind(
  project: string,
  kind: MapNodeKind,
): { label: string; to: string } | null {
  switch (kind) {
    case 'application':
      return { label: 'View requests', to: paths.requests(project) };
    case 'queue':
      return { label: 'View jobs', to: paths.jobs(project) };
    case 'database':
    case 'external':
      return { label: 'View spans', to: paths.spans(project) };
    default:
      return null;
  }
}

/** Which applications, queues, databases and external services talk to each other. */
export function MapPage() {
  const scope = useScope();
  const { data } = useSuspenseQuery(mapQueryOptions(scope));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const selectedNode =
    selectedNodeId !== null
      ? (data.nodes.find((node) => node.id === selectedNodeId) ?? null)
      : null;

  return (
    <Page>
      <PageHeader>
        <ProjectTitle subtitle="Follow incoming traffic through your apps, the queues between them and the services they call.">
          Map
        </ProjectTitle>
        <ScopeControls />
      </PageHeader>

      {data.nodes.length === 0 ? (
        <EmptyState title="Nothing to map in this time range">
          <p className="mb-3">
            The map is drawn from the requests, jobs and spans your applications
            send.
          </p>
          <NoTelemetryHint />
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          <Panel className="map-surface border-map-frame">
            <PanelBody className="flex flex-col gap-4 px-4 pt-2 pb-4">
              <MapGraph
                map={data}
                selectedNodeId={selectedNode?.id ?? null}
                onSelectNode={setSelectedNodeId}
                zoom={zoom}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <MapLegend />
                <div className="inline-flex items-center rounded-lg border border-border/80 bg-background/70 px-1 py-0.5 font-mono text-[10px] backdrop-blur-md">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    disabled={zoom <= MIN_ZOOM}
                    onClick={() =>
                      setZoom((z) =>
                        Math.max(
                          MIN_ZOOM,
                          Math.round((z - ZOOM_STEP) * 100) / 100,
                        ),
                      )
                    }
                    className="grid size-6 place-items-center rounded text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                  >
                    <MinusIcon className="size-3" />
                  </button>
                  <span className="min-w-10 text-center text-foreground/85 tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    disabled={zoom >= MAX_ZOOM}
                    onClick={() =>
                      setZoom((z) =>
                        Math.min(
                          MAX_ZOOM,
                          Math.round((z + ZOOM_STEP) * 100) / 100,
                        ),
                      )
                    }
                    className="grid size-6 place-items-center rounded text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
                  >
                    <PlusIcon className="size-3" />
                  </button>
                  <span aria-hidden className="mx-1 h-4 w-px bg-border" />
                  <button
                    type="button"
                    aria-label="Reset zoom"
                    title="Show the whole map"
                    onClick={() => setZoom(1)}
                    className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <Maximize2Icon className="size-3" />
                  </button>
                </div>
              </div>
              {data.sampled ? (
                <p className="font-mono text-[10px] text-map-meta">
                  Busy range: dotted links and client traffic are estimated from
                  the latest executions, not counted one by one.
                </p>
              ) : null}
            </PanelBody>
          </Panel>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Each query and outgoing HTTP call an app records adds its database
            or third-party API to the map. A dotted line is deduced, not
            recorded: two runs turned up in the same trace, such as a request
            that put a job on a queue or an app that called another one. Lines
            go pink once more than 1% of their runs fail, and red past 5%.
          </p>
        </div>
      )}

      <MapNodeSheet
        map={data}
        node={selectedNode}
        project={scope.project}
        onSelectNode={setSelectedNodeId}
        onClose={() => setSelectedNodeId(null)}
      />
    </Page>
  );
}

function MapNodeSheet({
  map,
  node,
  project,
  onSelectNode,
  onClose,
}: {
  map: MapDto;
  node: MapNodeDto | null;
  project: string;
  onSelectNode: (id: string) => void;
  onClose: () => void;
}) {
  const nodesById = new Map(map.nodes.map((n) => [n.id, n]));
  const outgoing = node
    ? map.edges
        .filter((e) => e.source === node.id)
        .toSorted((a, b) => b.count - a.count)
    : [];
  const incoming = node
    ? map.edges
        .filter((e) => e.target === node.id)
        .toSorted((a, b) => b.count - a.count)
    : [];
  const destination = node ? destinationForKind(project, node.kind) : null;
  const Icon = node ? NODE_ICONS[node.kind] : null;
  const health = node ? healthOf(node) : 'ok';

  return (
    <Sheet
      open={node !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="gap-0 overflow-hidden p-0 data-[side=right]:w-[92vw] data-[side=right]:sm:max-w-md"
      >
        {node && Icon ? (
          <>
            <SheetHeader className="border-b bg-card-header px-5 py-4 pr-12">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                <Icon className="size-3.5" aria-hidden />
                <span>{NODE_KIND_LABELS[node.kind]}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <SheetTitle className="font-mono text-base break-all">
                  {node.label}
                </SheetTitle>
                {showsErrorBadge(node) ? (
                  <span className="rounded-full border border-[#ea2845]/50 bg-[#ea2845]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#f25a72] tabular-nums">
                    {formatRate(node.errorRate ?? 0)} failed
                  </span>
                ) : null}
              </div>
              <SheetDescription className="sr-only">
                Architecture map details for {node.label}
              </SheetDescription>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
              <section className="flex flex-col gap-2">
                <h3 className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                  In this window
                </h3>
                <div className="rounded-xl border bg-background/40 px-4 py-2">
                  <KeyValueList>
                    <KeyValue label={node.unit}>
                      <span className="font-mono tabular-nums">
                        {formatCount(node.count)}
                      </span>
                    </KeyValue>
                    {node.avgMs !== null ? (
                      <KeyValue label="Avg. duration">
                        <span className="font-mono tabular-nums">
                          {formatDuration(node.avgMs)}
                        </span>
                      </KeyValue>
                    ) : null}
                    {node.errorRate !== null ? (
                      <KeyValue
                        label="Error rate"
                        tone={
                          health === 'failing' || health === 'elevated'
                            ? 'error'
                            : 'default'
                        }
                      >
                        <span className="font-mono tabular-nums">
                          {formatRate(node.errorRate)}
                        </span>
                      </KeyValue>
                    ) : null}
                  </KeyValueList>
                </div>
              </section>

              {outgoing.length > 0 ? (
                <EdgeNeighborSection
                  title="Calls"
                  edges={outgoing.map((edge) => ({
                    node: nodesById.get(edge.target),
                    id: edge.target,
                    count: edge.count,
                    errorRate: edge.errorRate,
                    inferred: edge.inferred,
                  }))}
                  onSelectNode={onSelectNode}
                />
              ) : null}

              {incoming.length > 0 ? (
                <EdgeNeighborSection
                  title="Called by"
                  edges={incoming.map((edge) => ({
                    node: nodesById.get(edge.source),
                    id: edge.source,
                    count: edge.count,
                    errorRate: edge.errorRate,
                    inferred: edge.inferred,
                  }))}
                  onSelectNode={onSelectNode}
                />
              ) : null}

              {destination ? (
                <div className="mt-auto border-t pt-4">
                  <Button variant="outline" size="sm" asChild>
                    <ScopedLink to={destination.to}>
                      <span>{destination.label}</span>
                      <ArrowRightIcon className="size-3.5" />
                    </ScopedLink>
                  </Button>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function EdgeNeighborSection({
  title,
  edges,
  onSelectNode,
}: {
  title: string;
  edges: Array<{
    node: MapNodeDto | undefined;
    id: string;
    count: number;
    errorRate: number | null;
    inferred: boolean;
  }>;
  onSelectNode: (id: string) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="flex flex-col divide-y divide-border/50 overflow-hidden rounded-xl border bg-background/40">
        {edges.map((entry) => {
          const target = entry.node;
          const Icon = target ? NODE_ICONS[target.kind] : null;
          const bad = entry.errorRate !== null && entry.errorRate > 0.01;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => onSelectNode(entry.id)}
              className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-foreground/[0.04]"
            >
              <span className="flex min-w-0 items-center gap-2">
                {Icon ? (
                  <Icon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                ) : null}
                <span className="truncate font-mono text-xs font-medium">
                  {target?.label ?? entry.id}
                </span>
                {entry.inferred ? (
                  <span className="rounded bg-secondary px-1 py-0.5 font-mono text-[9px] text-muted-foreground uppercase">
                    inferred
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums">
                {bad && entry.errorRate !== null ? (
                  <span className="text-[#f25a72]">
                    {formatRate(entry.errorRate)}
                  </span>
                ) : null}
                {target?.avgMs !== null && target?.avgMs !== undefined ? (
                  <span className="text-muted-foreground">
                    {formatDuration(target.avgMs)}
                  </span>
                ) : null}
                <span
                  className={cn(
                    'font-semibold',
                    bad ? 'text-[#f25a72]' : 'text-foreground/90',
                  )}
                >
                  {formatCount(entry.count)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
