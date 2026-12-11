import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { IngestTelemetryUseCase } from '../application/ingest-telemetry.use-case.js';
import { OtlpIngestController } from './otlp-ingest.controller.js';

function makeRequest(
  headers: Record<string, string> = { 'content-type': 'application/json' },
  applicationName = 'checkout-rust',
): Request {
  return { headers, applicationName } as unknown as Request;
}

describe('OtlpIngestController', () => {
  it('ingests valid OTLP/HTTP traces and returns {}', async () => {
    const execute = vi.fn().mockResolvedValue({ degraded: false });
    const controller = new OtlpIngestController({
      execute,
    } as unknown as IngestTelemetryUseCase);

    const result = await controller.traces('app-1', makeRequest(), {
      resourceSpans: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'orders-rust' } },
            ],
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: '01a265a7082d7d87a52fc918577f7b77',
                  spanId: '1111111111111111',
                  name: 'GET /health',
                  kind: 2,
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000010000000',
                },
              ],
            },
          ],
        },
      ],
    });

    expect(result).toEqual({});
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({
        serviceId: 'orders-rust',
        snapshots: [
          expect.objectContaining({
            ti: '01a265a7-082d-7d87-a52f-c918577f7b77',
            op: 'GET /health',
            d: 10,
          }),
        ],
      }),
    );
  });

  it('ingests valid OTLP/HTTP logs and returns {}', async () => {
    const execute = vi.fn().mockResolvedValue({ degraded: false });
    const controller = new OtlpIngestController({
      execute,
    } as unknown as IngestTelemetryUseCase);

    const result = await controller.logs('app-2', makeRequest(), {
      resourceLogs: [
        {
          scopeLogs: [
            {
              logRecords: [
                {
                  timeUnixNano: '1700000000123000000',
                  severityText: 'INFO',
                  body: { stringValue: 'Booted service' },
                },
              ],
            },
          ],
        },
      ],
    });

    expect(result).toEqual({});
    expect(execute).toHaveBeenCalledWith(
      'app-2',
      expect.objectContaining({
        serviceId: 'checkout-rust',
        logs: [
          expect.objectContaining({
            timestamp: 1_700_000_000_123,
            text: 'Booted service',
            level: 'log',
          }),
        ],
      }),
    );
  });

  it('rejects OTLP protobuf content types with 415', async () => {
    const controller = new OtlpIngestController({
      execute: vi.fn(),
    } as unknown as IngestTelemetryUseCase);

    await expect(
      controller.traces(
        'app-1',
        makeRequest({ 'content-type': 'application/x-protobuf' }),
        {},
      ),
    ).rejects.toThrow(UnsupportedMediaTypeException);

    await expect(
      controller.logs(
        'app-1',
        makeRequest({ 'content-type': 'application/protobuf' }),
        {},
      ),
    ).rejects.toThrow(UnsupportedMediaTypeException);
  });

  it('rejects non-object request bodies with 400', async () => {
    const controller = new OtlpIngestController({
      execute: vi.fn(),
    } as unknown as IngestTelemetryUseCase);

    await expect(
      controller.traces('app-1', makeRequest(), ['bad']),
    ).rejects.toThrow(BadRequestException);

    await expect(controller.logs('app-1', makeRequest(), null)).rejects.toThrow(
      BadRequestException,
    );
  });
});
