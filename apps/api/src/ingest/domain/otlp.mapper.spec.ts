import { describe, expect, it } from 'vitest';
import {
  formatOtlpSpanId,
  formatOtlpTraceId,
  mapOtlpLogsToBatches,
  mapOtlpTracesToBatches,
  nanoToMs,
  parseOtlpAttributes,
  resolveServiceId,
} from './otlp.mapper.js';

describe('OTLP primitive helpers', () => {
  it('normalizes 32-char hex traceIds into hyphenated UUIDs and drops all-zero ids', () => {
    expect(formatOtlpTraceId('01A265A7082D7D87A52FC918577F7B77')).toBe(
      '01a265a7-082d-7d87-a52f-c918577f7b77',
    );
    expect(formatOtlpTraceId('00000000000000000000000000000000')).toBeNull();
    expect(formatOtlpTraceId('')).toBeNull();
    expect(formatOtlpSpanId('0000000000000000')).toBeNull();
    expect(formatOtlpSpanId('ABCDEF1234567890')).toBe('abcdef1234567890');
  });

  it('converts nanosecond Unix timestamps without precision loss', () => {
    expect(nanoToMs('1700000000123456789')).toBe(1_700_000_000_123);
    expect(nanoToMs(1_700_000_000_000_000)).toBe(1_700_000_000);
    expect(nanoToMs('bad')).toBeNull();
  });

  it('decodes OTLP KeyValue attributes across scalar and nested types', () => {
    expect(
      parseOtlpAttributes([
        { key: 's', value: { stringValue: 'hello' } },
        { key: 'i', value: { intValue: '42' } },
        { key: 'd', value: { doubleValue: 3.14 } },
        { key: 'b', value: { boolValue: true } },
        {
          key: 'arr',
          value: {
            arrayValue: { values: [{ stringValue: 'x' }, { intValue: 2 }] },
          },
        },
        {
          key: 'obj',
          value: {
            kvlistValue: {
              values: [{ key: 'k', value: { stringValue: 'v' } }],
            },
          },
        },
      ]),
    ).toEqual({
      s: 'hello',
      i: 42,
      d: 3.14,
      b: true,
      arr: ['x', 2],
      obj: { k: 'v' },
    });
  });

  it('resolves serviceId with instance id and clamps to 100 chars', () => {
    expect(
      resolveServiceId({
        'service.name': 'rust-gateway',
        'service.instance.id': 'pod-1',
      }),
    ).toBe('rust-gateway@pod-1');
    expect(resolveServiceId({}, 'fallback-app')).toBe('fallback-app');
    expect(resolveServiceId({ 'service.name': 'a'.repeat(120) }).length).toBe(
      100,
    );
  });
});

describe('mapOtlpTracesToBatches', () => {
  it('maps HTTP server root span with nested DB, outbound HTTP, internal span, and exception', () => {
    const startNs = '1700000000000000000'; // 1700000000000 ms
    const dbStartNs = '1700000000010000000'; // +10ms
    const dbEndNs = '1700000000025000000'; // +25ms (15ms)
    const httpStartNs = '1700000000030000000'; // +30ms
    const httpEndNs = '1700000000090000000'; // +90ms (60ms)
    const childStartNs = '1700000000035000000'; // +35ms
    const childEndNs = '1700000000040000000'; // +40ms (5ms)
    const endNs = '1700000000100000000'; // +100ms

    const batches = mapOtlpTracesToBatches({
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'checkout-rust' } },
              { key: 'service.version', value: { stringValue: '1.4.0' } },
              { key: 'service.instance.id', value: { stringValue: 'node-a' } },
            ],
          },
          scopeSpans: [
            {
              scope: { name: 'tower_http' },
              spans: [
                // Intentionally place child spans before root to test out-of-order tree assembly
                {
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: '2222222222222222',
                  parentSpanId: '1111111111111111',
                  name: 'SELECT orders',
                  kind: 3,
                  startTimeUnixNano: dbStartNs,
                  endTimeUnixNano: dbEndNs,
                  attributes: [
                    { key: 'db.system', value: { stringValue: 'postgresql' } },
                    {
                      key: 'db.statement',
                      value: { stringValue: 'select * from orders' },
                    },
                  ],
                },
                {
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: '4444444444444444',
                  parentSpanId: '3333333333333333',
                  name: 'SignPayload',
                  kind: 1,
                  startTimeUnixNano: childStartNs,
                  endTimeUnixNano: childEndNs,
                  attributes: [
                    {
                      key: 'code.namespace',
                      value: { stringValue: 'App::StripeSigner' },
                    },
                    { key: 'code.function', value: { stringValue: 'sign' } },
                  ],
                },
                {
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: '3333333333333333',
                  parentSpanId: '1111111111111111',
                  name: 'HTTP POST',
                  kind: 3,
                  startTimeUnixNano: httpStartNs,
                  endTimeUnixNano: httpEndNs,
                  attributes: [
                    {
                      key: 'http.request.method',
                      value: { stringValue: 'POST' },
                    },
                    {
                      key: 'server.address',
                      value: { stringValue: 'api.stripe.com' },
                    },
                    { key: 'server.port', value: { intValue: 443 } },
                  ],
                  status: { code: 2, message: 'Bad Gateway' },
                  events: [
                    {
                      name: 'exception',
                      attributes: [
                        {
                          key: 'exception.type',
                          value: { stringValue: 'StripeTimeout' },
                        },
                        {
                          key: 'exception.message',
                          value: { stringValue: '502 from Stripe' },
                        },
                        {
                          key: 'exception.stacktrace',
                          value: {
                            stringValue:
                              'StripeTimeout: 502\n    at src/stripe.rs:42:5',
                          },
                        },
                      ],
                    },
                  ],
                },
                {
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: '1111111111111111',
                  parentSpanId: '',
                  name: 'POST /api/orders',
                  kind: 2,
                  startTimeUnixNano: startNs,
                  endTimeUnixNano: endNs,
                  attributes: [
                    {
                      key: 'http.request.method',
                      value: { stringValue: 'post' },
                    },
                    {
                      key: 'http.route',
                      value: { stringValue: '/api/orders' },
                    },
                    { key: 'url.path', value: { stringValue: '/api/orders' } },
                    {
                      key: 'url.query',
                      value: { stringValue: 'currency=USD' },
                    },
                    {
                      key: 'http.response.status_code',
                      value: { intValue: 502 },
                    },
                    { key: 'enduser.id', value: { stringValue: 'usr_99' } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(batches).toHaveLength(1);
    expect(batches[0]).toMatchObject({
      serviceId: 'checkout-rust@node-a',
      serviceVersion: '1.4.0',
      jobs: [],
    });

    const snap = batches[0].snapshots![0];
    expect(snap).toMatchObject({
      ti: '01a265a7-082d-7d87-a52f-c918577f7b77',
      d: 100,
      p: 'http',
      op: '/api/orders',
      u: 'usr_99',
      a: {
        m: 'POST',
        sc: 502,
        ou: '/api/orders?currency=USD',
      },
      e: {
        cls: 'HTTP 502',
        message: 'POST /api/orders returned 502',
      },
    });

    expect(snap.t).toHaveLength(2);
    expect(snap.t[0]).toMatchObject({
      s: '2222222222222222',
      c: 'pg',
      m: 'SELECT',
      d: 15,
      so: 10,
      ch: [],
    });
    expect(snap.t[1]).toMatchObject({
      s: '3333333333333333',
      c: 'http',
      m: 'POST api.stripe.com',
      d: 60,
      so: 30,
      e: {
        cls: 'StripeTimeout',
        message: '502 from Stripe',
        stack: 'StripeTimeout: 502\n    at src/stripe.rs:42:5',
      },
    });
    expect(snap.t[1].ch![0]).toMatchObject({
      s: '4444444444444444',
      c: 'App::StripeSigner',
      m: 'sign',
      d: 5,
      so: 35,
    });
  });

  it('maps messaging consumer spans (kind=5) into WireJobSnapshot', () => {
    const batches = mapOtlpTracesToBatches({
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'laravel-worker' } },
            ],
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: 'aaaa1111bbbb2222',
                  name: 'process-payout',
                  kind: 5,
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000250000000',
                  attributes: [
                    {
                      key: 'messaging.system',
                      value: { stringValue: 'rabbitmq' },
                    },
                    {
                      key: 'messaging.destination.name',
                      value: { stringValue: 'payouts' },
                    },
                    {
                      key: 'messaging.message.id',
                      value: { stringValue: 'job-77' },
                    },
                  ],
                  status: { code: 2, message: 'Bank rejected payout' },
                },
              ],
            },
          ],
        },
      ],
    });

    expect(batches).toHaveLength(1);
    expect(batches[0].snapshots).toEqual([]);
    expect(batches[0].jobs).toHaveLength(1);
    expect(batches[0].jobs![0]).toMatchObject({
      i: 'job-77',
      ti: '01a265a7-082d-7d87-a52f-c918577f7b77',
      q: 'payouts',
      n: 'process-payout',
      s: 'failed',
      d: 250,
      e: { cls: 'Error', message: 'Bank rejected payout' },
      t: [],
    });
  });

  it('returns empty batches for empty or malformed payloads', () => {
    expect(mapOtlpTracesToBatches(null)).toEqual([]);
    expect(mapOtlpTracesToBatches({})).toEqual([]);
    expect(mapOtlpTracesToBatches({ resourceSpans: ['bad'] })).toEqual([]);
  });
});

describe('mapOtlpLogsToBatches', () => {
  it('maps severity, timestamps, trace/span linkage, context, and attributes', () => {
    const batches = mapOtlpLogsToBatches({
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'billing-java' } },
              { key: 'service.version', value: { stringValue: '2.0.1' } },
            ],
          },
          scopeLogs: [
            {
              scope: { name: 'com.citypay.BillingService' },
              logRecords: [
                {
                  timeUnixNano: '1700000000456000000',
                  severityNumber: 17,
                  severityText: 'ERROR',
                  body: { stringValue: 'Invoice capture failed' },
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: '1234567890abcdef',
                  attributes: [{ key: 'invoiceId', value: { intValue: 901 } }],
                },
                {
                  observedTimeUnixNano: '1700000000500000000',
                  severityText: 'WARNING',
                  body: { stringValue: 'Retrying upstream call' },
                  traceId: '00000000000000000000000000000000',
                  spanId: '0000000000000000',
                },
                {
                  // empty record skipped
                  timeUnixNano: '1700000000600000000',
                },
              ],
            },
          ],
        },
      ],
    });

    expect(batches).toHaveLength(1);
    expect(batches[0]).toMatchObject({
      serviceId: 'billing-java',
      serviceVersion: '2.0.1',
    });
    expect(batches[0].logs).toEqual([
      {
        timestamp: 1_700_000_000_456,
        text: 'Invoice capture failed',
        traceId: '01a265a7-082d-7d87-a52f-c918577f7b77',
        spanId: '1234567890abcdef',
        level: 'error',
        context: 'com.citypay.BillingService',
        attributes: { invoiceId: 901 },
      },
      {
        timestamp: 1_700_000_000_500,
        text: 'Retrying upstream call',
        level: 'warn',
        context: 'com.citypay.BillingService',
      },
    ]);
  });

  it('handles empty or malformed log payloads safely', () => {
    expect(mapOtlpLogsToBatches(undefined)).toEqual([]);
    expect(mapOtlpLogsToBatches({ resourceLogs: [{}] })).toEqual([]);
  });
});
