import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** `http(s)://host[:port]`, no path: the exact `Origin` a page sends. */
const ORIGIN = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i;

export class CreateBrowserAppDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  /** Exact origins allowed to post beacons with this app's public key (≤ 20). */
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Matches(ORIGIN, { each: true })
  allowedOrigins: string[];

  /** Days views, requests and errors are kept (1–90, default 14). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  retentionDays?: number;
}

export class UpdateBrowserAppDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @Matches(ORIGIN, { each: true })
  allowedOrigins?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  retentionDays?: number;

  /** False rejects every beacon with 403 (the SDK then stops sending). */
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class BrowserAppDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
  name: string;
  /** Public by design: goes in the page's bundle and only allows posting beacons. */
  publicKey: string;
  allowedOrigins: string[];
  retentionDays: number;
  enabled: boolean;
  createdAt: string;
  @ApiProperty({ type: String, nullable: true })
  lastSeenAt: string | null;
}

export class BrowserWindowQueryDto {
  /** Hours back from now (1–720, default 24). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  hours?: number;
}

export class BrowserRequestsQueryDto extends BrowserWindowQueryDto {
  /** Only requests that failed: status ≥ 500 or no response. */
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  failed?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  route?: string;
}

/** 75th percentiles over the window; null without samples. */
export class BrowserVitalsDto {
  @ApiProperty({ type: Number, nullable: true })
  lcpMs: number | null;
  @ApiProperty({ type: Number, nullable: true })
  inpMs: number | null;
  @ApiProperty({ type: Number, nullable: true })
  cls: number | null;
  @ApiProperty({ type: Number, nullable: true })
  fcpMs: number | null;
  @ApiProperty({ type: Number, nullable: true })
  ttfbMs: number | null;
  @ApiProperty({ type: Number, nullable: true })
  loadMs: number | null;
}

export class BrowserOverviewDto {
  views: number;
  sessions: number;
  errors: number;
  requests: number;
  /** Requests with status ≥ 500 or no response. */
  failedRequests: number;
  vitals: BrowserVitalsDto;
}

export class BrowserRouteStatDto {
  route: string;
  views: number;
  errors: number;
  vitals: BrowserVitalsDto;
}

export class BrowserFrameDto {
  fn: string;
  /** Script path in the bundle (no origin, no query). */
  path: string;
  line: number;
  column: number;
}

export class BrowserErrorGroupDto {
  fingerprint: string;
  className: string;
  /** An error code, or "Error details withheld": raw messages are never stored. */
  message: string;
  count: number;
  sessions: number;
  firstSeenAt: string;
  lastSeenAt: string;
  @ApiProperty({ type: String, nullable: true })
  route: string | null;
  @ApiProperty({ type: String, nullable: true })
  release: string | null;
  @ApiProperty({ type: [BrowserFrameDto] })
  frames: BrowserFrameDto[];
}

export class BrowserErrorOccurrenceDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
  occurredAt: string;
  @ApiProperty({ type: String, nullable: true })
  viewId: string | null;
  @ApiProperty({ type: String, nullable: true })
  route: string | null;
  @ApiProperty({ type: String, nullable: true })
  release: string | null;
  @ApiProperty({ type: String, nullable: true })
  environment: string | null;
  handled: boolean;
  @ApiProperty({ type: String, nullable: true })
  browser: string | null;
  @ApiProperty({ type: String, nullable: true })
  os: string | null;
  @ApiProperty({ type: String, nullable: true })
  device: string | null;
  causes: string[];
  @ApiProperty({ type: [BrowserFrameDto] })
  frames: BrowserFrameDto[];
}

/** The backend request a browser request reached (same trace, caller span = its span). */
export class BrowserBackendLinkDto {
  @ApiProperty({ format: 'uuid' })
  applicationId: string;
  applicationName: string;
  /** Backend request id: the dashboard's request detail route. */
  @ApiProperty({ format: 'uuid' })
  requestId: string;
  operationId: string;
  @ApiProperty({ type: Number, nullable: true })
  statusCode: number | null;
  durationMs: number;
  calledAt: string;
}

export class BrowserRequestDto {
  spanId: string;
  traceId: string;
  @ApiProperty({ format: 'uuid' })
  viewId: string;
  startedAt: string;
  route: string;
  name: string;
  @ApiProperty({ type: String, nullable: true })
  host: string | null;
  @ApiProperty({ type: Number, nullable: true })
  statusCode: number | null;
  durationMs: number;
  /** Whether it carried `traceparent` (only those can reach a backend trace). */
  propagated: boolean;
  @ApiPropertyOptional({ type: BrowserBackendLinkDto, nullable: true })
  backend: BrowserBackendLinkDto | null;
}
