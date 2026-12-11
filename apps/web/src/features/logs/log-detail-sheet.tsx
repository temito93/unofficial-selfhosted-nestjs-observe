import { ApplicationBadge, LogLevelBadge } from '@/components/data/badges';
import { JsonBlock } from '@/components/data/code-block';
import { CopyButton, IdChip } from '@/components/data/copy';
import {
  KeyValue,
  KeyValueList,
  RecordList,
} from '@/components/data/key-value';
import { ScopedLink } from '@/components/scoped-link';
import {
  CodeFrameList,
  type CodeFrameTone,
} from '@/components/trace/code-frames';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApplicationNames } from '@/features/applications/use-application-names';
import { useTimezone } from '@/features/timezone/timezone-context';
import type { LogItemDto } from '@/lib/api/generated/api';
import { extractLogSourceInfo } from '@/lib/code-frames';
import { formatFullDateTime, shortId } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useProjectRef } from '@/lib/scope-hooks';
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  GitBranchIcon,
} from 'lucide-react';
import { useEffect } from 'react';

function codeFrameToneForLevel(level: LogItemDto['level']): CodeFrameTone {
  switch (level) {
    case 'fatal':
    case 'error':
      return 'error';
    case 'warn':
      return 'warn';
    case 'log':
      return 'log';
    default:
      return 'debug';
  }
}

export function LogDetailSheet({
  logs,
  selectedIndex,
  onSelectIndex,
  onClose,
  showTraceLinks = true,
}: {
  logs: readonly LogItemDto[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
  showTraceLinks?: boolean;
}) {
  const project = useProjectRef();
  const names = useApplicationNames();
  const {
    state: { timeZone, offsetLabel },
  } = useTimezone();
  const log = selectedIndex >= 0 ? logs[selectedIndex] : undefined;
  const appName = log ? (names.get(log.applicationId) ?? log.serviceId) : '';
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < logs.length - 1;

  useEffect(() => {
    if (!log) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowUp' && hasPrev) {
        event.preventDefault();
        onSelectIndex(selectedIndex - 1);
      } else if (event.key === 'ArrowDown' && hasNext) {
        event.preventDefault();
        onSelectIndex(selectedIndex + 1);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [log, hasPrev, hasNext, selectedIndex, onSelectIndex]);

  const { sourceLocation, frameView, remainingAttributes } =
    extractLogSourceInfo(log?.attributes);

  return (
    <Sheet
      open={Boolean(log)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="gap-0 overflow-hidden p-0 data-[side=right]:w-[92vw] data-[side=right]:sm:max-w-2xl"
      >
        {log ? (
          <>
            <SheetHeader className="border-b bg-card-header px-5 py-4 pr-12">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <LogLevelBadge level={log.level} />
                  <ApplicationBadge name={appName} />
                  <SheetTitle className="truncate font-mono text-sm">
                    {log.context || 'Application Log'}
                  </SheetTitle>
                </div>
                <div className="flex items-center gap-1.5">
                  {showTraceLinks ? (
                    log.traceId ? (
                      <Button
                        variant="outline"
                        size="sm"
                        asChild
                        className="h-7 border-[#ea2845] bg-[#ea2845] px-2.5 text-xs font-semibold text-white shadow-[0_0_14px_-4px_rgba(234,40,69,0.65)] hover:border-[#d61f3c] hover:bg-[#d61f3c] hover:text-white"
                      >
                        <ScopedLink
                          to={paths.trace(project, log.traceId)}
                          search={{ logId: log.id }}
                          onClick={onClose}
                        >
                          <GitBranchIcon className="size-3.5" />
                          View Journey
                        </ScopedLink>
                      </Button>
                    ) : (
                      <span
                        title="This log was emitted without a trace ID"
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed px-2 font-mono text-[11px] text-muted-foreground"
                      >
                        No trace ID
                      </span>
                    )
                  ) : null}
                  <span className="mr-1 font-mono text-xs text-muted-foreground tabular-nums">
                    {selectedIndex + 1} / {logs.length}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    disabled={!hasPrev}
                    onClick={() => onSelectIndex(selectedIndex - 1)}
                    aria-label="Previous log"
                    title="Previous log (↑)"
                  >
                    <ChevronUpIcon className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    disabled={!hasNext}
                    onClick={() => onSelectIndex(selectedIndex + 1)}
                    aria-label="Next log"
                    title="Next log (↓)"
                  >
                    <ChevronDownIcon className="size-3.5" />
                  </Button>
                </div>
              </div>
              <SheetDescription className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs">
                <span className="text-foreground/90 tabular-nums">
                  {formatFullDateTime(log.timestamp, undefined, timeZone)} (
                  {offsetLabel})
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <span>{log.timestamp}</span>
                  <CopyButton
                    value={log.timestamp}
                    label="Copy ISO timestamp"
                  />
                </span>
              </SheetDescription>
            </SheetHeader>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
              <Tabs defaultValue="formatted" className="gap-4">
                <div className="flex items-center justify-between gap-2">
                  <TabsList>
                    <TabsTrigger value="formatted">Formatted</TabsTrigger>
                    <TabsTrigger value="json">JSON</TabsTrigger>
                  </TabsList>
                  <CopyButton
                    value={JSON.stringify(log, null, 2)}
                    label="Copy log JSON"
                  />
                </div>

                <TabsContent
                  value="formatted"
                  className="mt-0 flex flex-col gap-5"
                >
                  <section className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                        Message
                      </h3>
                      <CopyButton value={log.text} label="Copy message" />
                    </div>
                    <pre className="rounded-xl border bg-background/60 px-3.5 py-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
                      {log.text}
                    </pre>
                  </section>

                  {frameView ? (
                    <section className="flex flex-col gap-2">
                      <h3 className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                        Source
                      </h3>
                      <CodeFrameList
                        frames={[frameView]}
                        topMarker="Logged at"
                        tone={codeFrameToneForLevel(log.level)}
                      />
                    </section>
                  ) : null}

                  <section className="flex flex-col gap-2">
                    <h3 className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                      Metadata
                    </h3>
                    <div className="rounded-xl border bg-background/40 px-4 py-2">
                      <KeyValueList>
                        <KeyValue label="Application">
                          <ApplicationBadge name={appName} />
                        </KeyValue>
                        <KeyValue label="Instance">{log.serviceId}</KeyValue>
                        <KeyValue label="Application ID">
                          <IdChip value={log.applicationId} length={16} />
                        </KeyValue>
                        <KeyValue label="Log ID">
                          <IdChip value={log.id} length={16} />
                        </KeyValue>
                        <KeyValue label="Level">{log.level ?? '–'}</KeyValue>
                        {log.context ? (
                          <KeyValue label="Context">{log.context}</KeyValue>
                        ) : null}
                        {sourceLocation ? (
                          <KeyValue label="Source">
                            <span className="inline-flex items-center gap-1.5">
                              <span>{sourceLocation}</span>
                              <CopyButton
                                value={sourceLocation}
                                label="Copy source location"
                              />
                            </span>
                          </KeyValue>
                        ) : null}
                        {log.traceId ? (
                          <KeyValue label="Trace ID">
                            <span className="inline-flex items-center gap-1.5">
                              {showTraceLinks ? (
                                <ScopedLink
                                  to={paths.trace(project, log.traceId)}
                                  search={{ logId: log.id }}
                                  onClick={onClose}
                                  className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
                                >
                                  {shortId(log.traceId, 16)}
                                  <ArrowUpRightIcon className="size-3.5" />
                                </ScopedLink>
                              ) : (
                                <span className="font-mono text-xs">
                                  {shortId(log.traceId, 16)}
                                </span>
                              )}
                              <CopyButton
                                value={log.traceId}
                                label="Copy trace id"
                              />
                            </span>
                          </KeyValue>
                        ) : null}
                        {log.spanId ? (
                          <KeyValue label="Span ID">
                            <IdChip value={log.spanId} length={16} />
                          </KeyValue>
                        ) : null}
                      </KeyValueList>
                    </div>
                  </section>

                  {remainingAttributes ? (
                    <section className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                          Attributes
                        </h3>
                        <CopyButton
                          value={JSON.stringify(remainingAttributes, null, 2)}
                          label="Copy attributes JSON"
                        />
                      </div>
                      <div className="rounded-xl border bg-background/40 px-4 py-2">
                        <RecordList
                          record={remainingAttributes}
                          className="py-1"
                        />
                      </div>
                    </section>
                  ) : null}
                </TabsContent>

                <TabsContent value="json" className="mt-0">
                  <JsonBlock value={log} className="max-h-none" />
                </TabsContent>
              </Tabs>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
