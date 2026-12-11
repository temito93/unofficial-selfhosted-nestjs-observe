import type { TraceDetailDto } from '@/lib/api/generated/api';
import { describe, expect, it } from 'vitest';
import { buildTraceJourney, scopeTraceToFocus } from './trace-journey-model';

const TRACE_ID = '01a26532-e569-7c1d-85c3-c78ae45e4e52';

function makeMultiServiceErrorTrace(): TraceDetailDto {
  return {
    traceId: TRACE_ID,
    requests: [
      {
        id: 'req-payment',
        applicationId: 'app-payment',
        serviceId: 'payment-api@host',
        serviceVersion: '1.0.2',
        operationId: 'OrdersController.createOrder',
        method: 'POST',
        url: '/api/v2/orders',
        protocol: 'http',
        statusCode: 502,
        durationMs: 712,
        hasError: true,
        calledAt: '2026-12-11T10:00:00.000Z',
        userId: null,
        tags: {},
        request: null,
        traceId: TRACE_ID,
        error: {
          cls: 'PaymentAppException',
          message: 'KEEPZ_BAD_GATEWAY',
          stack:
            'PaymentAppException: KEEPZ_BAD_GATEWAY\n    at KeepzDistributorClient.createOrder (apps/payment-api/src/keepz.client.ts:142:11)',
          codeFrames: [
            {
              file: 'apps/payment-api/src/keepz.client.ts',
              line: 142,
              firstLine: 140,
              lines: [
                'const res = await this.http.post(url, body);',
                'if (res.status >= 500) {',
                '  throw new PaymentAppException("KEEPZ_BAD_GATEWAY");',
                '}',
              ],
            },
          ],
        },
        trace: [
          {
            spanId: 'sp-1',
            name: 'OrdersService.createOrder',
            className: 'OrdersService',
            methodName: 'createOrder',
            origin: 'auto',
            startOffsetMs: 5,
            durationMs: 700,
            error: null,
            tags: {},
            children: [
              {
                spanId: 'sp-pg',
                name: 'pg.INSERT payment_intents',
                className: 'pg',
                methodName: 'INSERT',
                origin: 'auto',
                startOffsetMs: 12,
                durationMs: 14,
                error: null,
                tags: {
                  'db.system': 'postgresql',
                  'db.statement':
                    'INSERT INTO "payments"."payment_intents" ("id") VALUES ($1)',
                },
                children: [],
              },
              {
                spanId: 'sp-http',
                name: 'http.POST distributor.dev.keepz.me',
                className: 'http',
                methodName: 'POST',
                origin: 'auto',
                startOffsetMs: 40,
                durationMs: 650,
                error: true,
                tags: {
                  'http.host': 'distributor.dev.keepz.me',
                  'http.status_code': 502,
                },
                children: [],
              },
            ],
          },
        ],
      },
      {
        id: 'req-wallet',
        applicationId: 'app-wallet',
        serviceId: 'wallet-api@host',
        serviceVersion: '1.0.2',
        operationId: 'InternalWalletsController.checkEligibility',
        method: 'GET',
        url: '/internal/wallets/1/eligibility',
        protocol: 'http',
        statusCode: 200,
        durationMs: 24,
        hasError: false,
        calledAt: '2026-12-11T10:00:00.015Z',
        userId: null,
        tags: {},
        request: null,
        traceId: TRACE_ID,
        error: null,
        trace: [],
      },
    ],
    jobs: [],
    logs: [
      {
        id: 'log-warn-1',
        applicationId: 'app-payment',
        serviceId: 'payment-api@host',
        level: 'warn',
        context: 'GlobalExceptionFilter',
        text: 'http_application_exception',
        timestamp: '2026-12-11T10:00:00.700Z',
        traceId: TRACE_ID,
        spanId: null,
        attributes: {
          sourceFile: 'apps/payment-api/src/keepz.client.ts',
          sourceLine: 142,
          sourceFunction: 'KeepzDistributorClient.createOrder',
          sourceFrame: {
            file: 'apps/payment-api/src/keepz.client.ts',
            line: 142,
            firstLine: 140,
            lines: [
              'const res = await this.http.post(url, body);',
              'if (res.status >= 500) {',
              '  throw new PaymentAppException("KEEPZ_BAD_GATEWAY");',
            ],
          },
        },
      },
    ],
  };
}

describe('buildTraceJourney', () => {
  it('builds numbered non-overlapping nodes, keeps error tone red, and extracts SQL + code frames', () => {
    const names = new Map([
      ['app-payment', 'payment-api'],
      ['app-wallet', 'wallet-api'],
    ]);
    const journey = buildTraceJourney(makeMultiServiceErrorTrace(), {
      applicationNames: names,
    });

    expect(journey.nodes.map((n) => `${n.step}:${n.label}`)).toEqual([
      '01:payment-api',
      '02:PostgreSQL',
      '03:wallet-api',
      '04:distributor.dev.keepz.me',
    ]);

    // External Keepz node failed even though it took 650ms -> strictly error (not warning)
    const keepz = journey.nodes[3];
    expect(keepz.tone).toBe('error');
    expect(keepz.failed).toBe(true);
    expect(keepz.col).toBe(2);

    // Diagnosis points straight to Keepz failure
    expect(journey.diagnosis.tone).toBe('error');
    expect(journey.diagnosis.badge).toBe('ROOT CAUSE');
    expect(journey.diagnosis.jumpNodeIdx).toBe(3);

    // Payment execution substeps include spans, PG SQL, log with sourceFrame, and error frames
    const payment = journey.nodes[0];
    const sqlSub = payment.substeps.find((s) => s.kind === 'PG SQL');
    expect(sqlSub?.sql).toContain('INSERT INTO');

    const logSub = payment.substeps.find((s) => s.id === 'log:log-warn-1');
    expect(logSub?.codeFrames?.[0]?.line).toBe(142);
    expect(logSub?.sourceBasename).toBe('keepz.client.ts:142');

    const errSub = payment.substeps.find((s) => s.kind === 'ERROR');
    expect(errSub?.codeFrames?.[0]?.file).toBe(
      'apps/payment-api/src/keepz.client.ts',
    );

    // Return arc connects failing node back to entry
    const retEdge = journey.edges.find((e) => e.isReturn);
    expect(retEdge?.fromId).toBe(keepz.id);
    expect(retEdge?.toId).toBe(payment.id);
    expect(retEdge?.tone).toBe('error');
  });

  it('honors focusLogId and focusExecutionId for initial selection and marks focused log substep', () => {
    const trace = makeMultiServiceErrorTrace();
    const focusedByLog = buildTraceJourney(trace, { focusLogId: 'log-warn-1' });
    expect(focusedByLog.initialNodeIdx).toBe(0);
    const focusedSub =
      focusedByLog.nodes[0].substeps[focusedByLog.initialSubIdx];
    expect(focusedSub?.id).toBe('log:log-warn-1');
    expect(focusedSub?.isFocused).toBe(true);
    // Full journey before and after the log remains intact
    expect(focusedByLog.nodes).toHaveLength(4);

    const focusedByExec = buildTraceJourney(trace, {
      focusExecutionId: 'req-wallet',
    });
    expect(focusedByExec.initialNodeIdx).toBe(2);
    expect(focusedByExec.nodes[2].executionId).toBe('req-wallet');
  });

  it('prepends browser origin node when browserRequests exist and shifts downstream steps cleanly', () => {
    const trace: TraceDetailDto = {
      ...makeMultiServiceErrorTrace(),
      browserRequests: [
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'merchant-portal',
          route: '/payments',
          name: 'POST /api/v2/orders',
          spanId: '0123456789abcdef',
          startedAt: '2026-12-11T09:59:59.990Z',
          durationMs: 730,
          statusCode: 502,
        },
      ],
    };
    const names = new Map([
      ['app-payment', 'payment-api'],
      ['app-wallet', 'wallet-api'],
    ]);
    const journey = buildTraceJourney(trace, { applicationNames: names });
    expect(journey.nodes.map((n) => `${n.step}:${n.label}:${n.col}`)).toEqual([
      '01:merchant-portal:1',
      '02:payment-api:2',
      '03:PostgreSQL:3',
      '04:wallet-api:3',
      '05:distributor.dev.keepz.me:3',
    ]);
    expect(journey.nodes[0].kind).toBe('browser');
    expect(journey.nodes[1].fromLabel).toBe('01 merchant-portal (/payments)');
  });

  it('links sibling frontend polling requests back to browser instead of chaining them to each other', () => {
    const base = makeMultiServiceErrorTrace();
    const trace: TraceDetailDto = {
      ...base,
      requests: [
        base.requests[0],
        {
          ...base.requests[0],
          id: 'req-payment-poll-2',
          statusCode: 200,
          hasError: false,
          error: null,
          durationMs: 25,
          calledAt: '2026-12-11T10:00:15.000Z',
        },
        {
          ...base.requests[1],
          id: 'req-wallet-poll-2',
          calledAt: '2026-12-11T10:00:15.005Z',
        },
      ],
      browserRequests: [
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'backoffice-front',
          route: '/overview',
          name: 'GET /api/otc',
          spanId: '0123456789abcdef',
          startedAt: '2026-12-11T09:59:59.990Z',
          durationMs: 730,
          statusCode: 200,
        },
      ],
    };
    const names = new Map([
      ['app-payment', 'backoffice-api'],
      ['app-wallet', 'wallet-api'],
    ]);
    const journey = buildTraceJourney(trace, { applicationNames: names });
    const browserNode = journey.nodes[0];
    const poll1 = journey.nodes.find((n) => n.executionId === 'req-payment');
    const poll2 = journey.nodes.find(
      (n) => n.executionId === 'req-payment-poll-2',
    );
    const wallet2 = journey.nodes.find(
      (n) => n.executionId === 'req-wallet-poll-2',
    );

    expect(poll2?.col).toBe(poll1?.col);
    expect(poll2?.fromLabel).toContain('backoffice-front (/overview)');
    expect(
      journey.edges.some(
        (e) => e.fromId === browserNode.id && e.toId === poll2?.id,
      ),
    ).toBe(true);
    expect(
      journey.edges.some(
        (e) => e.fromId === poll2?.id && e.toId === wallet2?.id,
      ),
    ).toBe(true);
  });

  it('scopes multi-poll traces down to the focused execution or log chain via scopeTraceToFocus', () => {
    const base = makeMultiServiceErrorTrace();
    const trace: TraceDetailDto = {
      ...base,
      requests: [
        base.requests[0],
        base.requests[1],
        {
          ...base.requests[0],
          id: 'req-payment-poll-2',
          statusCode: 200,
          hasError: false,
          error: null,
          durationMs: 25,
          calledAt: '2026-12-11T10:00:15.000Z',
          tags: { 'trace.parent_span_id': 'fedcba9876543210' },
        },
        {
          ...base.requests[1],
          id: 'req-wallet-poll-2',
          calledAt: '2026-12-11T10:00:15.005Z',
        },
      ],
      logs: [
        ...base.logs,
        {
          ...base.logs[0],
          id: 'log-wallet-poll-2',
          applicationId: 'app-wallet',
          serviceId: 'wallet-api@host',
          level: 'log',
          text: 'wallet_poll_2_ok',
          timestamp: '2026-12-11T10:00:15.012Z',
        },
      ],
      browserRequests: [
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'backoffice-front',
          route: '/overview',
          name: 'GET /api/otc',
          spanId: '0123456789abcdef',
          startedAt: '2026-12-11T09:59:59.990Z',
          durationMs: 730,
          statusCode: 502,
        },
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'backoffice-front',
          route: '/overview',
          name: 'GET /api/otc',
          spanId: 'fedcba9876543210',
          startedAt: '2026-12-11T10:00:14.995Z',
          durationMs: 30,
          statusCode: 200,
        },
      ],
    };

    const byExec = scopeTraceToFocus(trace, {
      focusExecutionId: 'req-payment-poll-2',
    });
    expect(byExec.hasSiblings).toBe(true);
    expect(byExec.totalExecutions).toBe(4);
    expect(byExec.scopedExecutions).toBe(2);
    expect(byExec.trace.requests.map((r) => r.id)).toEqual([
      'req-payment-poll-2',
      'req-wallet-poll-2',
    ]);
    expect(byExec.trace.logs.map((l) => l.id)).toEqual(['log-wallet-poll-2']);
    expect(byExec.trace.browserRequests?.map((b) => b.spanId)).toEqual([
      'fedcba9876543210',
    ]);

    // Focusing a log inside downstream wallet-api resolves up to its parent poll #2 chain
    const byLog = scopeTraceToFocus(trace, {
      focusLogId: 'log-wallet-poll-2',
    });
    expect(byLog.hasSiblings).toBe(true);
    expect(byLog.trace.requests.map((r) => r.id)).toEqual([
      'req-payment-poll-2',
      'req-wallet-poll-2',
    ]);
    expect(byLog.trace.logs.map((l) => l.id)).toEqual(['log-wallet-poll-2']);

    // Focusing poll #1 excludes sibling poll #2 logs AND far-away logs instead of falling back to matching[0]
    const traceWithExtraLogs: TraceDetailDto = {
      ...trace,
      logs: [
        ...trace.logs,
        {
          ...base.logs[0],
          id: 'log-payment-poll-2',
          text: 'payment_poll_2_ok',
          timestamp: '2026-12-11T10:00:15.020Z',
        },
        {
          ...base.logs[0],
          id: 'log-orphan-late',
          text: 'unrelated_late_log',
          timestamp: '2026-12-11T10:01:00.000Z',
        },
        {
          ...base.logs[0],
          id: 'log-by-span-id',
          applicationId: 'app-wallet',
          serviceId: 'wallet-api@host',
          text: 'matched_by_span_id_despite_clock_skew',
          spanId: 'sp-wallet-poll-2',
          timestamp: '2026-12-11T10:00:00.020Z',
        },
      ],
      requests: trace.requests.map((r) =>
        r.id === 'req-wallet-poll-2'
          ? {
              ...r,
              trace: [
                {
                  spanId: 'sp-wallet-poll-2',
                  name: 'WalletsService.check',
                  className: 'WalletsService',
                  methodName: 'check',
                  origin: 'auto',
                  startOffsetMs: 1,
                  durationMs: 10,
                  error: null,
                  tags: {},
                  children: [],
                },
              ],
            }
          : r,
      ),
    };

    const poll1Scoped = scopeTraceToFocus(traceWithExtraLogs, {
      focusExecutionId: 'req-payment',
    });
    expect(poll1Scoped.trace.logs.map((l) => l.id)).toEqual(['log-warn-1']);

    const poll2Scoped = scopeTraceToFocus(traceWithExtraLogs, {
      focusExecutionId: 'req-payment-poll-2',
    });
    expect(poll2Scoped.trace.logs.map((l) => l.id)).toEqual([
      'log-wallet-poll-2',
      'log-payment-poll-2',
      'log-by-span-id',
    ]);
  });

  it('marks slow successful jobs as warning and handles zero-duration / log-only traces cleanly', () => {
    const slowJobTrace: TraceDetailDto = {
      traceId: TRACE_ID,
      requests: [],
      jobs: [
        {
          id: 'job-1',
          applicationId: 'app-payment',
          serviceId: 'payment-api',
          serviceVersion: 'local',
          queue: 'graphile',
          name: 'sync_keepz_balance_cron',
          jobId: '42',
          status: 'completed',
          durationMs: 1220,
          waitMs: 5,
          attemptsMade: 1,
          maxAttempts: 3,
          enqueuedAt: null,
          calledAt: '2026-12-11T10:00:00.000Z',
          error: null,
          tags: {},
          traceId: TRACE_ID,
          trace: [
            {
              spanId: 'sp-ext',
              name: 'http.POST distributor.dev.keepz.me',
              className: 'http',
              methodName: 'POST',
              origin: 'auto',
              startOffsetMs: 10,
              durationMs: 1100,
              error: null,
              tags: {
                'http.host': 'distributor.dev.keepz.me',
                'http.status_code': 200,
              },
              children: [],
            },
          ],
        },
      ],
      logs: [],
    };
    const slowJourney = buildTraceJourney(slowJobTrace);
    expect(slowJourney.nodes[0].tone).toBe('warning');
    expect(slowJourney.nodes[1].tone).toBe('warning');
    expect(slowJourney.diagnosis.badge).toBe('SLOW TRACE');

    const logOnlyTrace: TraceDetailDto = {
      traceId: TRACE_ID,
      requests: [],
      jobs: [],
      logs: [
        {
          id: 'l1',
          applicationId: 'app-payment',
          serviceId: 'payment-api',
          level: 'log',
          context: 'Bootstrap',
          text: 'application_started',
          timestamp: '2026-12-11T10:00:00.000Z',
          traceId: TRACE_ID,
          spanId: null,
          attributes: null,
        },
      ],
    };
    const logJourney = buildTraceJourney(logOnlyTrace);
    expect(logJourney.totalMs).toBe(1);
    expect(logJourney.nodes).toHaveLength(1);
    expect(logJourney.nodes[0].substeps).toHaveLength(1);
    expect(logJourney.diagnosis.badge).toBe('HEALTHY');
  });

  it('places backoffice-api outbound HTTP beside wallet-api and aligns wallet-api PostgreSQL next to wallet-api', () => {
    const trace: TraceDetailDto = {
      traceId: TRACE_ID,
      browserRequests: [
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'backoffice-front',
          route: '/overview',
          name: 'GET /api/otc',
          spanId: 'br-span-1',
          startedAt: '2026-12-11T10:00:00.000Z',
          durationMs: 320,
          statusCode: 304,
        },
      ],
      requests: [
        {
          id: 'req-backoffice',
          applicationId: 'app-backoffice',
          serviceId: 'backoffice-api',
          serviceVersion: '1.0.2',
          operationId: 'OtcController.list',
          method: 'GET',
          url: '/api/otc',
          protocol: 'http',
          statusCode: 304,
          durationMs: 313,
          hasError: false,
          calledAt: '2026-12-11T10:00:00.010Z',
          userId: null,
          tags: { 'trace.parent_span_id': 'br-span-1' },
          request: null,
          traceId: TRACE_ID,
          error: null,
          trace: [
            {
              spanId: 'sp-auth',
              name: 'http.POST auth.testenv.citypay.io',
              className: 'http',
              methodName: 'POST auth.testenv.citypay.io',
              origin: 'auto',
              startOffsetMs: 5,
              durationMs: 293,
              error: null,
              tags: { 'http.host': 'auth.testenv.citypay.io' },
              children: [],
            },
            {
              spanId: 'sp-local',
              name: 'http.GET localhost:3000',
              className: 'http',
              methodName: 'GET localhost:3000',
              origin: 'auto',
              startOffsetMs: 8,
              durationMs: 12,
              error: null,
              tags: { 'http.host': 'localhost:3000' },
              children: [],
            },
          ],
        },
        {
          id: 'req-wallet',
          applicationId: 'app-wallet',
          serviceId: 'wallet-api',
          serviceVersion: '1.0.2',
          operationId: 'InternalController.get',
          method: 'GET',
          url: '/api/v1/internal',
          protocol: 'http',
          statusCode: 200,
          durationMs: 10.5,
          hasError: false,
          calledAt: '2026-12-11T10:00:00.020Z',
          userId: null,
          tags: {},
          request: null,
          traceId: TRACE_ID,
          error: null,
          trace: [
            {
              spanId: 'sp-pg',
              name: 'pg.SELECT',
              className: 'pg',
              methodName: 'SELECT',
              origin: 'auto',
              startOffsetMs: 1,
              durationMs: 7.5,
              error: null,
              tags: {
                'db.system': 'postgresql',
                'db.statement': 'SELECT 1',
              },
              children: [],
            },
          ],
        },
      ],
      jobs: [],
      logs: [],
    };
    const journey = buildTraceJourney(trace);
    const byLabel = new Map(journey.nodes.map((n) => [n.label, n]));
    const wallet = byLabel.get('wallet-api')!;
    const auth = byLabel.get('auth.testenv.citypay.io')!;
    const local = byLabel.get('localhost:3000')!;
    const pg = byLabel.get('PostgreSQL')!;

    expect(journey.nodes.map((n) => `${n.step}:${n.label}:${n.col}`)).toEqual([
      '01:backoffice-front:1',
      '02:backoffice-api:2',
      '03:auth.testenv.citypay.io:3',
      '04:localhost:3000:3',
      '05:wallet-api:3',
      '06:PostgreSQL:4',
    ]);
    expect(pg.row).toBe(wallet.row);
    expect(auth.row).toBeLessThan(local.row);
    expect(local.row).toBeLessThan(wallet.row);
    expect(auth.fromLabel).toBe('02 backoffice-api');
    expect(local.fromLabel).toBe('02 backoffice-api');
    expect(pg.fromLabel).toBe('05 wallet-api');
  });

  it('extracts OTLP 2.x semantic attributes and matches closest browserRequest when parent_span_id is absent', () => {
    const base = makeMultiServiceErrorTrace();
    const otelTrace: TraceDetailDto = {
      traceId: TRACE_ID,
      browserRequests: [
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'portal-front',
          route: '/first',
          name: 'GET /api/orders',
          spanId: 'br-1',
          startedAt: '2026-12-11T10:00:00.000Z',
          durationMs: 50,
          statusCode: 200,
        },
        {
          browserApplicationId: 'br-1',
          browserApplicationName: 'portal-front',
          route: '/second',
          name: 'GET /api/orders',
          spanId: 'br-2',
          startedAt: '2026-12-11T10:00:20.000Z',
          durationMs: 40,
          statusCode: 200,
        },
      ],
      requests: [
        {
          ...base.requests[0],
          id: 'req-1',
          tags: {},
          trace: [
            {
              spanId: 'sp-mysql',
              name: 'SELECT orders',
              className: 'mysql2',
              methodName: 'SELECT',
              origin: 'auto',
              startOffsetMs: 2,
              durationMs: 8,
              error: null,
              tags: {
                'db.system.name': 'mysql',
                'db.query.text': 'SELECT * FROM orders',
              },
              children: [],
            },
            {
              spanId: 'sp-otel-http',
              name: 'POST external',
              className: 'http',
              methodName: 'POST api.example.com:8443',
              origin: 'auto',
              startOffsetMs: 12,
              durationMs: 20,
              error: null,
              tags: {
                'server.address': 'api.example.com',
                'server.port': 8443,
                'http.response.status_code': 201,
              },
              children: [],
            },
          ],
        },
        {
          ...base.requests[0],
          id: 'req-2',
          calledAt: '2026-12-11T10:00:20.005Z',
          tags: {},
          trace: [],
        },
      ],
      jobs: [],
      logs: [],
    };

    const scopedSecond = scopeTraceToFocus(otelTrace, {
      focusExecutionId: 'req-2',
    });
    expect(scopedSecond.trace.browserRequests?.map((b) => b.route)).toEqual([
      '/second',
    ]);

    const journey = buildTraceJourney(otelTrace);
    const mysqlNode = journey.nodes.find((n) => n.kind === 'db');
    const httpNode = journey.nodes.find((n) => n.kind === 'external');
    expect(mysqlNode?.label).toBe('MySQL');
    expect(mysqlNode?.substeps[0]?.sql).toBe('SELECT * FROM orders');
    expect(httpNode?.label).toBe('api.example.com:8443');
    expect(httpNode?.substeps[0]?.badge).toBe('201');
  });
});
