import type {
  ErrorGroupDetailDto,
  JobDetailDto,
  LogItemDto,
  RequestDetailDto,
  TraceDetailDto,
  TraceSpanDto,
} from '@/lib/api/generated/api';
import {
  describeCodeFrames,
  frameLocation,
  type CodeFrameView,
} from '@/lib/code-frames';

/** Bounds on the trace context put in the prompt, to keep it short and on topic. */
export const PROMPT_LIMITS = {
  executions: 10,
  spans: 40,
  logs: 30,
  logText: 300,
  spanError: 200,
} as const;

export type TraceContext =
  | { status: 'loaded'; trace: TraceDetailDto }
  | { status: 'unavailable' }
  | { status: 'none' };

export interface AgentPromptInput {
  group: ErrorGroupDetailDto;
  /** Display name of the group's application, when known. */
  applicationName: string | null;
  trace: TraceContext;
}

const LANGUAGES: Record<string, string> = {
  ts: 'ts',
  tsx: 'tsx',
  mts: 'ts',
  cts: 'ts',
  js: 'js',
  jsx: 'jsx',
  mjs: 'js',
  cjs: 'js',
};

function languageOf(file: string): string {
  return LANGUAGES[file.split('.').pop()?.toLowerCase() ?? ''] ?? '';
}

/** A fenced block whose fence is longer than any backtick run inside. */
export function fence(content: string, language = ''): string {
  const longest = Math.max(
    2,
    ...[...content.matchAll(/`+/g)].map((match) => match[0].length),
  );
  const marks = '`'.repeat(longest + 1);
  return `${marks}${language}\n${content}\n${marks}`;
}

/** One line, cut to `max` characters. */
function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Inline code that survives backticks in the value. */
function code(value: string): string {
  const flat = value.replace(/\s+/g, ' ');
  return flat.includes('`') ? `\`\` ${flat} \`\`` : `\`${flat}\``;
}

export function renderCodeFrame(frame: CodeFrameView): string {
  const last = frame.firstLine + frame.lines.length - 1;
  const width = String(last).length;
  const body = frame.lines
    .map((text, i) => {
      const number = frame.firstLine + i;
      const mark = number === frame.line ? '>' : ' ';
      return `${mark} ${String(number).padStart(width)} | ${text}`;
    })
    .join('\n');
  return fence(body, languageOf(frame.file));
}

function executionsOf(trace: TraceDetailDto) {
  return [
    ...trace.requests.map((r) => ({ kind: 'request' as const, item: r })),
    ...trace.jobs.map((j) => ({ kind: 'job' as const, item: j })),
  ].sort((a, b) => a.item.calledAt.localeCompare(b.item.calledAt));
}

function describeExecution(
  entry:
    | { kind: 'request'; item: RequestDetailDto }
    | { kind: 'job'; item: JobDetailDto },
  sampleId: string | null,
): string {
  const parts: string[] = [];
  if (entry.kind === 'request') {
    const r = entry.item;
    parts.push(`request ${code(r.operationId)}`);
    if (r.statusCode !== null) parts.push(`status ${r.statusCode}`);
  } else {
    const j = entry.item;
    parts.push(`job ${code(`${j.queue}/${j.name}`)}`);
    if (j.status) parts.push(j.status);
  }
  parts.push(`${Math.round(entry.item.durationMs)} ms`);
  parts.push(`instance ${code(entry.item.serviceId)}`);
  if (entry.item.serviceVersion)
    parts.push(`version ${code(entry.item.serviceVersion)}`);
  const failed =
    entry.kind === 'request'
      ? entry.item.hasError
      : entry.item.error !== null && entry.item.status !== 'failed';
  if (failed) parts.push(entry.kind === 'request' ? 'failed' : 'error');
  const sample = entry.item.id === sampleId ? ' (this error)' : '';
  return `- ${parts.join(' · ')}${sample}`;
}

function spanLines(spans: TraceSpanDto[]): string[] {
  const lines: string[] = [];
  const visit = (nodes: TraceSpanDto[], depth: number) => {
    for (const span of nodes) {
      if (lines.length >= PROMPT_LIMITS.spans) return;
      const name = span.name ?? `${span.className}.${span.methodName}`;
      const parts = [code(name)];
      if (span.durationMs !== null)
        parts.push(`${Math.round(span.durationMs)} ms`);
      if (span.error === true) parts.push('failed');
      else if (span.error)
        parts.push(
          `failed: ${oneLine(
            `${span.error.cls ? `${span.error.cls}: ` : ''}${span.error.message}`,
            PROMPT_LIMITS.spanError,
          )}`,
        );
      lines.push(`${'  '.repeat(depth)}- ${parts.join(' · ')}`);
      visit(span.children, depth + 1);
    }
  };
  visit(spans, 0);
  return lines;
}

function logLine(log: LogItemDto): string {
  const level = log.level ? log.level.toUpperCase() : 'LOG';
  const context = log.context ? ` [${log.context}]` : '';
  return `${log.timestamp} ${level}${context} ${oneLine(log.text, PROMPT_LIMITS.logText)}`;
}

function traceSection(
  group: ErrorGroupDetailDto,
  context: TraceContext,
): string[] {
  if (context.status === 'none') return [];
  const out = ['', '## Trace context', ''];
  if (context.status === 'unavailable') {
    out.push(
      'The trace of this occurrence could not be loaded from the collector.',
    );
    return out;
  }
  const { trace } = context;
  const executions = executionsOf(trace);
  if (executions.length > 0) {
    out.push('Executions in the trace:', '');
    for (const entry of executions.slice(0, PROMPT_LIMITS.executions))
      out.push(describeExecution(entry, group.sampleExecutionId));
    if (executions.length > PROMPT_LIMITS.executions)
      out.push(`- … ${executions.length - PROMPT_LIMITS.executions} more`);
  }
  const sample = executions.find((e) => e.item.id === group.sampleExecutionId);
  const spans = sample ? spanLines(sample.item.trace) : [];
  if (spans.length > 0) {
    out.push('', 'Spans of the failing execution:', '', ...spans);
  }
  if (trace.logs.length > 0) {
    const logs = trace.logs.slice(-PROMPT_LIMITS.logs);
    out.push(
      '',
      trace.logs.length > logs.length
        ? `Logs of the trace (last ${logs.length} of ${trace.logs.length}):`
        : 'Logs of the trace:',
      '',
      fence(logs.map(logLine).join('\n'), 'text'),
    );
  }
  return out;
}

/**
 * Markdown for a coding agent, built only from what the collector returned for this
 * error: no field is filled in when it is missing. Everything here was redacted at
 * ingest; captured request payloads, headers, tags and log attributes are left out.
 */
export function buildAgentPrompt({
  group,
  applicationName,
  trace,
}: AgentPromptInput): string {
  const frames = describeCodeFrames(group.stack, group.codeFrames);
  const release = group.serviceVersion;
  const facts = [
    `- Type: ${code(group.errorClass ?? 'Error')}`,
    `- Source: ${group.source}`,
  ];
  if (group.culprit) facts.push(`- Operation: ${code(group.culprit)}`);
  if (applicationName) facts.push(`- Application: ${code(applicationName)}`);
  facts.push(`- Instance (serviceId): ${code(group.serviceId)}`);
  facts.push(
    `- Release: ${release ? code(release) : 'not reported for this occurrence'}`,
  );
  facts.push(
    `- Occurrences in the selected time range: ${group.count} (first seen ${group.firstSeenAt}, last seen ${group.lastSeenAt})`,
  );
  if (group.sampleTraceId)
    facts.push(`- Trace ID: ${code(group.sampleTraceId)}`);

  const out = [
    '# Investigate and fix a production error',
    '',
    'The details below are about the most recent occurrence of this error, as recorded by the self-hosted NestJS Observe collector. The stack trace and code excerpts come from that same occurrence' +
      (release ? ` (release ${code(release)}).` : '.'),
    '',
    '## Error',
    '',
    ...facts,
    '',
    'Message:',
    '',
    fence(group.message || '(empty message)', 'text'),
  ];

  out.push('', '## Stack trace', '');
  out.push(
    group.stack ? fence(group.stack, 'text') : 'No stack trace was captured.',
  );

  out.push('', '## Code at the frames', '');
  if (frames.length === 0) {
    out.push('No source excerpts were captured for this occurrence.');
  } else {
    frames.forEach((frame, i) => {
      const where = frameLocation(frame);
      const title = frame.functionName
        ? `${code(frame.functionName)} at ${code(where)}`
        : code(where);
      const label = i === 0 && frame.isTopOfStack ? 'Thrown at ' : '';
      out.push(`### ${label}${title}`, '', renderCodeFrame(frame), '');
    });
    out.pop();
  }

  out.push(...traceSection(group, trace));

  out.push(
    '',
    '## What to do',
    '',
    `1. Open the repository of this application${release ? ` and check out the code of release ${code(release)} (the tag or commit it was built from)` : ''}. Confirm the files and lines above match; if they do not, say so instead of assuming.`,
    '2. Find the root cause of the error from the stack trace, the code and the trace context.',
    '3. Propose the smallest fix that addresses the root cause, and add or update tests that fail without it and pass with it.',
    '4. Do not invent facts that are not in this report or the code. If something needed is missing, list what you would need.',
    '',
  );
  return out.join('\n');
}
