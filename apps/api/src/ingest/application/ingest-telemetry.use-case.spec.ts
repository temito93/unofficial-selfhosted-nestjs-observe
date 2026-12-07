import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../config/env.js';
import type { TelemetryBatchRecord } from '../domain/telemetry.js';
import type { WireTelemetryBatch } from '../domain/wire.js';
import { IngestTelemetryUseCase } from './ingest-telemetry.use-case.js';
import { TelemetryWriter } from './ports.js';

/** In-memory adapter of the output port. */
class FakeTelemetryWriter extends TelemetryWriter {
  readonly batches: TelemetryBatchRecord[] = [];
  failWith: Error | null = null;

  async write(batch: TelemetryBatchRecord): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.batches.push(batch);
  }
}

const config = (retentionDays: number) =>
  ({
    get: (key: string) => (key === 'RETENTION_DAYS' ? retentionDays : ''),
  }) as unknown as ConfigService<Env, true>;

const NOW = new Date('2026-10-30T12:00:00Z');
const DAY = 86_400_000;
const APP = '0192b8c2-1a2b-7c3d-8e4f-123456789abc';

const requestAt = (date: Date) => ({
  ct: date.toISOString(),
  ti: 'trace',
  op: 'GET /',
  t: [],
});

describe('IngestTelemetryUseCase', () => {
  let writer: FakeTelemetryWriter;
  let useCase: IngestTelemetryUseCase;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    writer = new FakeTelemetryWriter();
    useCase = new IngestTelemetryUseCase(writer, config(14));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes the mapped batch once and never asks the agent to degrade', async () => {
    const reply = await useCase.execute(APP, {
      serviceId: 'svc',
      snapshots: [requestAt(NOW)],
    });
    expect(reply).toEqual({ degraded: false });
    expect(writer.batches).toHaveLength(1);
    expect(writer.batches[0]).toMatchObject({
      applicationId: APP,
      service: { serviceId: 'svc', seenAt: NOW },
    });
    expect(writer.batches[0].requests).toHaveLength(1);
  });

  it('drops events older than RETENTION_DAYS', async () => {
    await useCase.execute(APP, {
      serviceId: 'svc',
      snapshots: [
        requestAt(new Date(NOW.getTime() - 14 * DAY - 1)),
        requestAt(new Date(NOW.getTime() - 14 * DAY)),
      ],
    });
    expect(writer.batches[0].requests).toHaveLength(1);
  });

  it('honors a different retention from the config', async () => {
    useCase = new IngestTelemetryUseCase(writer, config(1));
    await useCase.execute(APP, {
      serviceId: 'svc',
      snapshots: [requestAt(new Date(NOW.getTime() - 2 * DAY))],
    });
    expect(writer.batches[0].requests).toEqual([]);
  });

  it('accepts up to one day of clock skew into the future', async () => {
    await useCase.execute(APP, {
      serviceId: 'svc',
      snapshots: [
        requestAt(new Date(NOW.getTime() + DAY)),
        requestAt(new Date(NOW.getTime() + DAY + 1)),
      ],
    });
    expect(writer.batches[0].requests).toHaveLength(1);
  });

  it('still writes a batch with nothing in it (it records the instance)', async () => {
    await useCase.execute(APP, { serviceId: 'svc' } as WireTelemetryBatch);
    expect(writer.batches).toHaveLength(1);
  });

  it('propagates writer failures', async () => {
    writer.failWith = new Error('db down');
    await expect(useCase.execute(APP, { serviceId: 'svc' })).rejects.toThrow(
      'db down',
    );
  });
});

describe('telemetry secrets at the persistence boundary', () => {
  it('redacts captured requests and forwarded log secrets without mutating the batch', async () => {
    const writer = new FakeTelemetryWriter();
    const useCase = new IngestTelemetryUseCase(writer, config(14));
    const now = new Date();
    const batch: WireTelemetryBatch = {
      serviceId: 'svc',
      snapshots: [
        {
          ...requestAt(now),
          rq: {
            headers: {
              Authorization: 'raw-auth-secret',
              Cookie: 'raw-cookie-secret',
            },
            body: { password: 'raw-password-secret' },
          },
        },
      ],
      logs: [
        {
          timestamp: now.getTime(),
          text: 'request Authorization: Bearer raw-log-secret',
          attributes: { api_key: 'raw-api-key-secret' },
        },
      ],
    };
    await useCase.execute(APP, batch);
    const stored = JSON.stringify(writer.batches);
    for (const secret of [
      'raw-auth-secret',
      'raw-cookie-secret',
      'raw-password-secret',
      'raw-log-secret',
      'raw-api-key-secret',
    ])
      expect(stored).not.toContain(secret);
    expect(stored).toContain('[REDACTED]');
    expect(JSON.stringify(batch)).toContain('raw-password-secret');
  });
});

describe('source context at the persistence boundary', () => {
  it('redacts secrets in code frames and keeps line numbering', async () => {
    const writer = new FakeTelemetryWriter();
    const useCase = new IngestTelemetryUseCase(writer, config(14));
    const now = new Date();
    const lines = [
      "const apiKey = 'raw-code-api-key';",
      'const pem = `',
      '-----BEGIN PRIVATE KEY-----',
      'raw-pem-body-secret',
      '-----END PRIVATE KEY-----',
      '`;',
      "throw new Error('boom');",
    ];
    await useCase.execute(APP, {
      serviceId: 'svc',
      snapshots: [
        {
          ...requestAt(now),
          e: {
            message: 'boom',
            stack: 'Error: boom\n    at f (/app/src/a.ts:7:7)',
            codeFrames: [
              { file: '/app/src/a.ts', line: 7, firstLine: 1, lines },
            ],
          },
        },
      ],
    });
    const [frame] = writer.batches[0].errors[0].codeFrames!;
    const stored = JSON.stringify(writer.batches);
    expect(stored).not.toContain('raw-code-api-key');
    expect(stored).not.toContain('raw-pem-body-secret');
    expect(frame.lines).toHaveLength(lines.length);
    expect(frame.lines[6]).toBe("throw new Error('boom');");
    expect(writer.batches[0].requests[0].error?.codeFrames?.[0].lines).toEqual(
      frame.lines,
    );
  });

  it('stores an error with oversized code frames instead of rejecting the batch', async () => {
    const writer = new FakeTelemetryWriter();
    const useCase = new IngestTelemetryUseCase(writer, config(14));
    const frames = Array.from({ length: 50 }, (_, i) => ({
      file: `/app/src/${i}.ts`,
      line: 1,
      firstLine: 1,
      lines: ['x'.repeat(5000)],
    }));
    await useCase.execute(APP, {
      serviceId: 'svc',
      snapshots: [
        {
          ...requestAt(new Date()),
          e: { message: 'boom', codeFrames: frames },
        },
      ],
    });
    const stored = writer.batches[0].errors[0].codeFrames!;
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.length).toBeLessThanOrEqual(20);
    expect(stored.every((f) => f.lines[0].length <= 500)).toBe(true);
  });
});
