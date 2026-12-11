import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { JobDetailDto } from '../jobs/jobs.dto.js';
import { LogItemDto } from '../logs/logs.dto.js';
import {
  BrowserOriginDto,
  RequestDetailDto,
} from '../requests/requests.dto.js';

export class TraceDetailDto {
  traceId: string;
  @ApiProperty({ type: [RequestDetailDto] })
  requests: RequestDetailDto[];
  @ApiProperty({ type: [JobDetailDto] })
  jobs: JobDetailDto[];
  /** Logs carrying this trace id, oldest first. */
  @ApiProperty({ type: [LogItemDto] })
  logs: LogItemDto[];
  @ApiPropertyOptional({ type: [BrowserOriginDto] })
  browserRequests?: BrowserOriginDto[];
}
