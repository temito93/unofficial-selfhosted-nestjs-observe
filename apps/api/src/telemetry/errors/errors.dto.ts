import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { TimeBucketDto, WireCodeFrameDto } from '../common/common.dto.js';
import { PageQueryDto, TimeRangeQueryDto } from '../common/query.dto.js';

export const ERROR_SOURCES = ['request', 'job'] as const;

export class ErrorsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ERROR_SOURCES, enumName: 'ErrorSource' })
  @IsOptional()
  @IsIn(ERROR_SOURCES)
  source?: 'request' | 'job';

  /** Case-insensitive substring of the message or error class. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

/** The time range limits the timeline and occurrences; default 1h. */
export class ErrorDetailQueryDto extends TimeRangeQueryDto {}

export class ErrorGroupDto {
  id: string;
  fingerprint: string;
  /** Error groups are per application. */
  applicationId: string;
  /** Instance (serviceId) of the most recent occurrence. */
  serviceId: string;
  @ApiProperty({ type: String, nullable: true })
  errorClass: string | null;
  message: string;
  @ApiProperty({ enum: ERROR_SOURCES, enumName: 'ErrorSource' })
  source: 'request' | 'job';
  /** operationId or `queue/name` where it happens most. */
  @ApiProperty({ type: String, nullable: true })
  culprit: string | null;
  /** Occurrences in the time range (of the instance, when filtered by one). */
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export class ErrorOccurrenceDto {
  /** Request or job id, links to its detail route. */
  executionId: string;
  @ApiProperty({ enum: ERROR_SOURCES, enumName: 'ErrorSource' })
  source: 'request' | 'job';
  traceId: string;
  applicationId: string;
  /** Instance (the agent's serviceId). */
  serviceId: string;
  occurredAt: string;
}

export class ErrorGroupDetailDto extends ErrorGroupDto {
  /**
   * Stack of the group's sample: its most recent occurrence (at `lastSeenAt`). The
   * sample fields below all describe that one occurrence.
   */
  @ApiProperty({ type: String, nullable: true })
  stack: string | null;
  /**
   * Source around the in-app frames of `stack`, as captured by the agent for the
   * sample; empty when it was not captured (or before the collector stored it).
   */
  @ApiProperty({ type: [WireCodeFrameDto] })
  codeFrames: WireCodeFrameDto[];
  /** Version (release) the sample ran; null when the agent reported none or it is unknown. */
  @ApiProperty({ type: String, nullable: true })
  serviceVersion: string | null;
  /** Request or job id of the sample; null for groups last sampled before it was recorded. */
  @ApiProperty({ type: String, nullable: true })
  sampleExecutionId: string | null;
  /** Trace id of the sample; null for groups last sampled before it was recorded. */
  @ApiProperty({ type: String, nullable: true })
  sampleTraceId: string | null;
  @ApiProperty({ type: [TimeBucketDto] })
  timeline: TimeBucketDto[];
  /** Most recent occurrences in the time range. */
  @ApiProperty({ type: [ErrorOccurrenceDto] })
  occurrences: ErrorOccurrenceDto[];
}

export class ErrorGroupPageDto {
  @ApiProperty({ type: [ErrorGroupDto] })
  items: ErrorGroupDto[];
  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}
