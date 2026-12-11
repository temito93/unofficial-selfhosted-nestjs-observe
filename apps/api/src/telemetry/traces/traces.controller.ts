import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../../auth/http/permission.decorator.js';
import { normalizeTraceUuid } from '../../browser/browser-trace-lookup.js';
import { BrowserRepository } from '../../browser/browser.repository.js';
import { ScopeQueryDto } from '../common/query.dto.js';
import { ScopeResolver } from '../common/scope.js';
import { JobsRepository } from '../jobs/jobs.repository.js';
import { LogsRepository } from '../logs/logs.repository.js';
import { RequestsRepository } from '../requests/requests.repository.js';
import { TraceDetailDto } from './traces.dto.js';

@ApiTags('traces')
@RequirePermission('telemetry.read')
@Controller('traces')
export class TracesController {
  constructor(
    private readonly requests: RequestsRepository,
    private readonly jobs: JobsRepository,
    private readonly logs: LogsRepository,
    private readonly browser: BrowserRepository,
    private readonly scopes: ScopeResolver,
  ) {}

  /**
   * Every execution sharing the trace id, plus its logs. Uses the trace_id index of
   * each partition, since a trace id carries no time.
   */
  @Get(':traceId')
  @ApiOperation({
    operationId: 'getTrace',
    summary: 'Executions and logs sharing a trace id',
  })
  @ApiOkResponse({ type: TraceDetailDto })
  @ApiNotFoundResponse()
  async detail(
    @Param('traceId') traceId: string,
    @Query() query: ScopeQueryDto,
  ): Promise<TraceDetailDto> {
    if (traceId.length === 0 || traceId.length > 255) {
      throw new BadRequestException('Invalid trace id');
    }
    const resolvedTraceId = normalizeTraceUuid(traceId) ?? traceId;
    const scope = await this.scopes.resolve(query);
    const [requests, jobs, logs, browserRequests] = await Promise.all([
      this.requests.findByTraceId(scope, resolvedTraceId),
      this.jobs.findByTraceId(scope, resolvedTraceId),
      this.logs.findByTraceId(scope, resolvedTraceId),
      this.browser.findByTraceId(scope.projectId, resolvedTraceId),
    ]);
    if (
      requests.length === 0 &&
      jobs.length === 0 &&
      logs.length === 0 &&
      browserRequests.length === 0
    ) {
      throw new NotFoundException(`Trace ${traceId} not found`);
    }
    return { traceId: resolvedTraceId, requests, jobs, logs, browserRequests };
  }
}
