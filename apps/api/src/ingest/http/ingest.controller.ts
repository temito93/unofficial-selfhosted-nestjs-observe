import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../auth/http/public.decorator.js';
import { IngestProfilesUseCase } from '../application/ingest-profiles.use-case.js';
import { IngestTelemetryUseCase } from '../application/ingest-telemetry.use-case.js';
import type { WireIngestReply } from '../domain/wire.js';
import { IngestApplication, IngestAuthGuard } from './ingest-auth.guard.js';
import { IngestRateLimitGuard } from './ingest-rate-limit.guard.js';
import {
  parseProfilesPayload,
  parseTelemetryBatch,
} from './payload-validation.js';

/**
 * Endpoints called by the @nestjs/observe agent (see docs/protocol.md). They are a
 * contract with a third party: paths and response semantics must not change.
 * Served outside the `/api` prefix, and authenticated by API key instead of the
 * dashboard's session.
 */
@ApiExcludeController()
@Public()
@Controller('applications')
@UseGuards(IngestAuthGuard, IngestRateLimitGuard)
export class IngestController {
  constructor(
    private readonly ingestTelemetry: IngestTelemetryUseCase,
    private readonly ingestProfiles: IngestProfilesUseCase,
  ) {}

  /** gzip JSON batch; body-parser inflates it based on Content-Encoding. */
  @Post('telemetry')
  @HttpCode(200)
  telemetry(
    @IngestApplication() applicationId: string,
    @Body() body: unknown,
  ): Promise<WireIngestReply> {
    return this.ingestTelemetry.execute(
      applicationId,
      parseTelemetryBatch(body),
    );
  }

  @Post('profiles')
  @HttpCode(200)
  async profiles(
    @IngestApplication() applicationId: string,
    @Body() body: unknown,
  ): Promise<Record<string, never>> {
    await this.ingestProfiles.execute(
      applicationId,
      parseProfilesPayload(body),
    );
    return {};
  }
}
