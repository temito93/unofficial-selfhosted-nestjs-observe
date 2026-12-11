import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UnsupportedMediaTypeException,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../auth/http/public.decorator.js';
import { IngestTelemetryUseCase } from '../application/ingest-telemetry.use-case.js';
import {
  mapOtlpLogsToBatches,
  mapOtlpTracesToBatches,
} from '../domain/otlp.mapper.js';
import {
  IngestApplication,
  IngestAuthGuard,
  ingestApplicationName,
} from './ingest-auth.guard.js';
import { IngestRateLimitGuard } from './ingest-rate-limit.guard.js';
import {
  parseOtlpLogsPayload,
  parseOtlpTracesPayload,
} from './payload-validation.js';

function assertOtlpJsonContentType(request: Request): void {
  const raw = request.headers['content-type'];
  const contentType = (Array.isArray(raw) ? raw[0] : raw)?.toLowerCase() ?? '';
  if (
    contentType.includes('application/x-protobuf') ||
    contentType.includes('application/protobuf')
  ) {
    throw new UnsupportedMediaTypeException(
      'OTLP protobuf is not supported; configure OTEL_EXPORTER_OTLP_PROTOCOL=http/json',
    );
  }
}

/**
 * OpenTelemetry OTLP/HTTP JSON ingest endpoints (`POST /v1/traces` and `POST /v1/logs`).
 * Authenticated by the same API key headers (`x-api-key` / `x-api-secret`) as native ingest.
 */
@ApiExcludeController()
@Public()
@Controller('v1')
@UseGuards(IngestAuthGuard, IngestRateLimitGuard)
export class OtlpIngestController {
  constructor(private readonly ingestTelemetry: IngestTelemetryUseCase) {}

  @Post('traces')
  @HttpCode(200)
  async traces(
    @IngestApplication() applicationId: string,
    @Req() request: Request,
    @Body() body: unknown,
  ): Promise<Record<string, never>> {
    assertOtlpJsonContentType(request);
    const payload = parseOtlpTracesPayload(body);
    const batches = mapOtlpTracesToBatches(
      payload,
      ingestApplicationName(request),
    );
    for (const batch of batches) {
      await this.ingestTelemetry.execute(applicationId, batch);
    }
    return {};
  }

  @Post('logs')
  @HttpCode(200)
  async logs(
    @IngestApplication() applicationId: string,
    @Req() request: Request,
    @Body() body: unknown,
  ): Promise<Record<string, never>> {
    assertOtlpJsonContentType(request);
    const payload = parseOtlpLogsPayload(body);
    const batches = mapOtlpLogsToBatches(
      payload,
      ingestApplicationName(request),
    );
    for (const batch of batches) {
      await this.ingestTelemetry.execute(applicationId, batch);
    }
    return {};
  }
}
