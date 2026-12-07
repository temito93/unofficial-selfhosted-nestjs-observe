import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { redactSecrets } from '../domain/redact-secrets.js';
import { ProfileWriter } from './ports.js';

export interface ProfilesPayload {
  serviceNode?: unknown;
  sampleRateHz?: unknown;
  windows: unknown[];
}

/** Stores raw profile windows. Aggregation into flame graphs is future work. */
@Injectable()
export class IngestProfilesUseCase {
  private readonly redactKeys: string;
  constructor(
    private readonly writer: ProfileWriter,
    config: ConfigService<Env, true>,
  ) {
    this.redactKeys = config.get('TELEMETRY_REDACT_KEYS', { infer: true });
  }

  async execute(
    applicationId: string,
    payload: ProfilesPayload,
  ): Promise<void> {
    if (payload.windows.length === 0) return;
    payload = redactSecrets(payload, this.redactKeys);
    await this.writer.write({
      applicationId,
      receivedAt: new Date(),
      serviceNode:
        typeof payload.serviceNode === 'string' ? payload.serviceNode : null,
      sampleRateHz:
        typeof payload.sampleRateHz === 'number' &&
        Number.isFinite(payload.sampleRateHz)
          ? payload.sampleRateHz
          : null,
      windows: payload.windows,
    });
  }
}
