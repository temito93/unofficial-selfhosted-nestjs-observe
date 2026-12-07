import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { limitCodeFrames } from '../domain/code-frames.js';
import { redactSecrets } from '../domain/redact-secrets.js';
import { mapTelemetryBatch } from '../domain/telemetry-batch.mapper.js';
import type { WireIngestReply, WireTelemetryBatch } from '../domain/wire.js';
import { TelemetryWriter } from './ports.js';

const DAY_MS = 86_400_000;
/** Accept events up to this far in the future (agent clock skew). */
const MAX_CLOCK_SKEW_MS = DAY_MS;

@Injectable()
export class IngestTelemetryUseCase {
  private readonly retentionMs: number;
  private readonly redactKeys: string;

  constructor(
    private readonly writer: TelemetryWriter,
    config: ConfigService<Env, true>,
  ) {
    this.retentionMs = config.get('RETENTION_DAYS', { infer: true }) * DAY_MS;
    this.redactKeys = config.get('TELEMETRY_REDACT_KEYS', { infer: true });
  }

  async execute(
    applicationId: string,
    batch: WireTelemetryBatch,
  ): Promise<WireIngestReply> {
    const receivedAt = new Date();
    const record = mapTelemetryBatch(
      applicationId,
      // Source context is bounded first, so the redaction scans only what is kept.
      redactSecrets(limitCodeFrames(batch), this.redactKeys),
      receivedAt,
      {
        notBefore: new Date(receivedAt.getTime() - this.retentionMs),
        notAfter: new Date(receivedAt.getTime() + MAX_CLOCK_SKEW_MS),
      },
    );
    await this.writer.write(record);
    // A self-hosted collector never asks the agent to degrade.
    return { degraded: false };
  }
}
