import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import type {
  Primitive,
  WireCodeFrame,
  WireError,
} from '../../ingest/domain/wire.js';

/** Shared response DTOs. Classes (not interfaces) so they appear in the OpenAPI spec. */

/** OpenAPI schema for `Record<string, string | number | boolean>`. */
export const TAGS_SCHEMA: ApiPropertyOptions = {
  type: 'object',
  additionalProperties: {
    oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
  },
};

/** OpenAPI schema for a free-form JSON object. */
export const JSON_OBJECT_SCHEMA: ApiPropertyOptions = {
  type: 'object',
  additionalProperties: true,
};

export class PercentilesDto {
  p50: number;
  p95: number;
  p99: number;
  /** Mean. */
  avg: number;
}

export class TimeBucketDto {
  /** Bucket start (ISO). */
  t: string;
  count: number;
  errors: number;
  p95: number;
  /** Mean duration (ms). */
  avg: number;
  /** Requests with statusCode 400-499 (always 0 for jobs and error occurrences). */
  status4xx: number;
  /** Requests with statusCode >= 500 (always 0 for jobs and error occurrences). */
  status5xx: number;
}

/**
 * Source around one in-app stack frame, as captured by the agent at throw time
 * (bounded and redacted by the collector). Function name and column are not sent:
 * they are on the matching line of the error's `stack`.
 */
export class WireCodeFrameDto implements WireCodeFrame {
  /** Path of the file the frame points at. */
  file: string;
  /** 1-based line the frame points at: the line to highlight. */
  line: number;
  /** 1-based line number of `lines[0]`. */
  firstLine: number;
  /** Source lines `firstLine` through `firstLine + lines.length - 1`. */
  lines: string[];
}

/** Error as reported by the agent. */
export class WireErrorDto implements WireError {
  /** Error class name. */
  cls?: string;
  message: string;
  stack?: string;
  @ApiPropertyOptional(TAGS_SCHEMA)
  tags?: Record<string, Primitive>;
  /** In-app frames of `stack` with source around them, top of the stack first. */
  @ApiPropertyOptional({ type: [WireCodeFrameDto] })
  codeFrames?: WireCodeFrameDto[];
}

export const SPAN_ORIGINS = ['manual', 'auto'] as const;

@ApiExtraModels(WireErrorDto)
export class TraceSpanDto {
  @ApiProperty({ type: String, nullable: true })
  spanId: string | null;

  @ApiProperty({ type: String, nullable: true })
  name: string | null;

  @ApiProperty({ enum: SPAN_ORIGINS, enumName: 'SpanOrigin' })
  origin: 'manual' | 'auto';

  className: string;
  methodName: string;

  @ApiProperty({ type: Number, nullable: true })
  durationMs: number | null;

  /** Start offset from the operation start, in ms. */
  @ApiProperty({ type: Number, nullable: true })
  startOffsetMs: number | null;

  @ApiProperty(TAGS_SCHEMA)
  tags: Record<string, Primitive>;

  /** Error details, or `true` when the span failed without details. */
  @ApiProperty({
    oneOf: [{ $ref: getSchemaPath(WireErrorDto) }, { type: 'boolean' }],
    nullable: true,
  })
  error: WireError | boolean | null;

  @ApiProperty({ type: () => [TraceSpanDto] })
  children: TraceSpanDto[];
}
