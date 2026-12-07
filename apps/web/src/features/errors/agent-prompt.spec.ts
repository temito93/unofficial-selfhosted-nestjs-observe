import type {
  ErrorGroupDetailDto,
  RequestDetailDto,
  TraceDetailDto,
} from '@/lib/api/generated/api';
import { describe, expect, it } from 'vitest';
import { buildAgentPrompt, fence, PROMPT_LIMITS } from './agent-prompt';

const STACK =
  'TypeError: boom\n    at UsersService.find (/app/src/users.service.ts:12:9)\n    at UsersController.get (/app/src/users.controller.ts:8:5)';

const group = (
  overrides: Partial<ErrorGroupDetailDto> = {},
): ErrorGroupDetailDto => ({
  id: '7',
  fingerprint: 'abc',
  applicationId: 'app-1',
  serviceId: 'wallet-api-1',
  errorClass: 'TypeError',
  message: 'boom',
  source: 'request',
  culprit: 'GET /users/:id',
  count: 3,
  firstSeenAt: '2026-12-07T10:00:00.000Z',
  lastSeenAt: '2026-12-07T11:00:00.000Z',
  stack: STACK,
  codeFrames: [
    {
      file: '/app/src/users.service.ts',
      line: 12,
      firstLine: 11,
      lines: ['  const user = rows[0];', '  return user.name;', '}'],
    },
  ],
  serviceVersion: '2.3.1',
  sampleExecutionId: 'exec-1',
  sampleTraceId: 'trace-1',
  timeline: [],
  occurrences: [],
  ...overrides,
});

const request = (
  overrides: Partial<RequestDetailDto> = {},
): RequestDetailDto => ({
  id: 'exec-1',
  applicationId: 'app-1',
  calledAt: '2026-12-07T11:00:00.000Z',
  durationMs: 12.4,
  error: { message: 'boom' },
  hasError: true,
  method: 'GET',
  operationId: 'GET /users/:id',
  protocol: 'http',
  request: { headers: { authorization: 'raw-header-value' } },
  serviceId: 'wallet-api-1',
  serviceVersion: '2.3.1',
  statusCode: 500,
  tags: { tenant: 'raw-tag-value' },
  trace: [
    {
      spanId: 's1',
      name: null,
      origin: 'auto',
      className: 'UsersController',
      methodName: 'get',
      durationMs: 11,
      startOffsetMs: 0,
      tags: {},
      error: { cls: 'TypeError', message: 'boom' },
      children: [],
    },
  ],
  traceId: 'trace-1',
  url: '/users/1?token=raw-url-value',
  userId: 'raw-user-id',
  ...overrides,
});

const trace = (overrides: Partial<TraceDetailDto> = {}): TraceDetailDto => ({
  traceId: 'trace-1',
  requests: [request()],
  jobs: [],
  logs: [
    {
      id: 'l1',
      applicationId: 'app-1',
      serviceId: 'wallet-api-1',
      timestamp: '2026-12-07T11:00:00.000Z',
      level: 'error',
      context: 'UsersService',
      text: 'lookup failed\nfor user',
      traceId: 'trace-1',
      spanId: null,
      attributes: { password: 'raw-attribute-value' },
    },
  ],
  ...overrides,
});

describe('buildAgentPrompt', () => {
  it('includes the error, release, stack and the matching code frame', () => {
    const prompt = buildAgentPrompt({
      group: group(),
      applicationName: 'Wallet API',
      trace: { status: 'none' },
    });
    expect(prompt).toContain('- Type: `TypeError`');
    expect(prompt).toContain('- Application: `Wallet API`');
    expect(prompt).toContain('- Release: `2.3.1`');
    expect(prompt).toContain('- Operation: `GET /users/:id`');
    expect(prompt).toContain('- Trace ID: `trace-1`');
    expect(prompt).toContain(STACK);
    expect(prompt).toContain(
      '### Thrown at `UsersService.find` at `/app/src/users.service.ts:12:9`',
    );
    expect(prompt).toContain('> 12 |   return user.name;');
    expect(prompt).toContain('  11 |   const user = rows[0];');
    expect(prompt).toContain('```ts\n');
    expect(prompt).toContain('check out the code of release `2.3.1`');
    expect(prompt).toContain('add or update tests');
    expect(prompt).not.toContain('## Trace context');
  });

  it('says what is missing instead of inventing it', () => {
    const prompt = buildAgentPrompt({
      group: group({
        codeFrames: [],
        serviceVersion: null,
        sampleTraceId: null,
        culprit: null,
        stack: null,
      }),
      applicationName: null,
      trace: { status: 'none' },
    });
    expect(prompt).toContain('- Release: not reported for this occurrence');
    expect(prompt).toContain('No stack trace was captured.');
    expect(prompt).toContain('No source excerpts were captured');
    expect(prompt).not.toContain('Trace ID');
    expect(prompt).not.toContain('Application:');
    expect(prompt).not.toContain('Operation:');
    expect(prompt).not.toContain('check out the code of release');
  });

  it('summarizes the trace without payloads, tags, URLs or log attributes', () => {
    const prompt = buildAgentPrompt({
      group: group(),
      applicationName: null,
      trace: { status: 'loaded', trace: trace() },
    });
    expect(prompt).toContain('## Trace context');
    expect(prompt).toContain(
      '- request `GET /users/:id` · status 500 · 12 ms · instance `wallet-api-1` · version `2.3.1` · failed (this error)',
    );
    expect(prompt).toContain(
      '- `UsersController.get` · 11 ms · failed: TypeError: boom',
    );
    expect(prompt).toContain(
      '2026-12-07T11:00:00.000Z ERROR [UsersService] lookup failed for user',
    );
    for (const raw of [
      'raw-header-value',
      'raw-tag-value',
      'raw-url-value',
      'raw-user-id',
      'raw-attribute-value',
    ])
      expect(prompt).not.toContain(raw);
  });

  it('bounds the logs and notes an unavailable trace', () => {
    const logs = Array.from({ length: 50 }, (_, i) => ({
      ...trace().logs[0],
      id: `l${i}`,
      text: `log ${i}`,
    }));
    const prompt = buildAgentPrompt({
      group: group(),
      applicationName: null,
      trace: { status: 'loaded', trace: trace({ logs }) },
    });
    expect(prompt).toContain(`last ${PROMPT_LIMITS.logs} of 50`);
    expect(prompt).not.toContain('log 19\n');
    expect(prompt).toContain('log 49');
    expect(
      buildAgentPrompt({
        group: group(),
        applicationName: null,
        trace: { status: 'unavailable' },
      }),
    ).toContain('could not be loaded');
  });
});

describe('fence', () => {
  it('uses a fence longer than any backtick run in the content', () => {
    expect(fence('a ``` b', 'ts')).toBe('````ts\na ``` b\n````');
    expect(fence('plain')).toBe('```\nplain\n```');
  });
});
