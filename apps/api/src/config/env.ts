import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import { validateDatabaseSchema } from '../database/schema.js';
import { corsOrigins, trustedProxies } from '../http-security.js';

// Transforms read the raw value from `obj`, because implicit conversion has already
// turned strings like "false" into `true` by the time `value` is passed in.
interface RawTransform {
  obj: Record<string, unknown>;
  key: string;
}

const toBoolean = ({ obj, key }: RawTransform) => {
  const value = obj[key];
  if (value === undefined || value === '') return true;
  if (typeof value === 'boolean') return value;
  return (
    typeof value === 'string' &&
    ['1', 'true', 'yes', 'on'].includes(value.toLowerCase())
  );
};

/** Environment variables read by the API (and the migrate CLI). See the root `.env.example`. */
export class Env {
  @IsString() APP_TIMEZONE: string = 'UTC';
  @IsString() COUNTRY: string = '';
  @IsString() MAILER_SMTP_HOST: string = '';
  @IsString() MAILER_SMTP_PORT: string = '587';
  @IsString() MAILER_SMTP_USERNAME: string = '';
  @IsString() MAILER_SMTP_PASSWORD: string = '';
  @IsString() MAILER_FROM: string = '';
  @IsString() OBSERVE_DASHBOARD_URL: string = '';
  @Transform(toBoolean) @IsBoolean() WEEKLY_EMAIL_WORKER_ENABLED: boolean =
    true;

  @IsInt()
  @Min(1)
  @Max(65535)
  API_PORT: number = 3000;

  /** Comma-separated trusted proxy IPs/CIDRs. Empty: ignore forwarding headers. */
  @IsString()
  TRUST_PROXY: string = '';

  /** Exact dashboard origins; empty: same-origin dashboard only. */
  @IsString()
  CORS_ORIGINS: string = 'http://localhost:5173';

  // The DATABASE_* defaults match docker-compose, so the app can boot (e.g. preview mode) without env.
  @IsString()
  @MinLength(1)
  DATABASE_HOST: string = 'localhost';

  @IsInt()
  @Min(1)
  @Max(65535)
  DATABASE_PORT: number = 5432;

  @IsString()
  @MinLength(1)
  DATABASE_USER: string = 'observe';

  @IsString()
  DATABASE_PASSWORD: string = 'observe';

  @IsString()
  @MinLength(1)
  DATABASE_NAME: string = 'observe';

  /** Dedicated collector schema; public is never searched. */
  @IsString()
  DATABASE_SCHEMA: string = 'observe';

  /** Max connections in the pg pool. */
  @IsInt()
  @Min(1)
  @Max(200)
  DATABASE_POOL_MAX: number = 10;

  /** Apply pending migrations when the API starts. */
  @Transform(toBoolean)
  @IsBoolean()
  DATABASE_MIGRATE_ON_START: boolean = true;

  @IsInt()
  @Min(1)
  @Max(3650)
  RETENTION_DAYS: number = 14;

  /** Shared budget for both ingest endpoints, per application across all pods. */
  @IsInt()
  @Min(1)
  @Max(10000)
  INGEST_REQUESTS_PER_MINUTE: number = 120;

  /** Browser beacons per browser app per minute, across all pods. */
  @IsInt()
  @Min(1)
  @Max(100000)
  BROWSER_REQUESTS_PER_MINUTE: number = 600;

  /** Browser beacons per browser app and client IP per minute. */
  @IsInt()
  @Min(1)
  @Max(10000)
  BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE: number = 30;

  /** Extra sensitive JSON keys (comma-separated), in addition to built-in secret names. */
  @IsString()
  TELEMETRY_REDACT_KEYS: string = '';

  /** Days of per-minute rollups (charts and stats) to keep; at least RETENTION_DAYS. */
  @IsInt()
  @Min(1)
  @Max(3650)
  AGGREGATE_RETENTION_DAYS: number = 90;

  /** Built dashboard to serve from `/` (set in the Docker image). Unset: API only. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  DASHBOARD_DIR?: string;

  /**
   * Self-observation with an API key of your own. Unset: the dashboard's self-observe
   * switch decides (ADR 0009).
   */
  @IsOptional()
  @IsString()
  OBSERVE_APP_KEY?: string;

  @IsOptional()
  @IsString()
  OBSERVE_APP_SECRET?: string;

  /** Where the collector sends its own telemetry, usually itself. */
  @IsOptional()
  @IsString()
  OBSERVE_ENDPOINT?: string;
}

export function validateEnv(config: Record<string, unknown>): Env {
  const env = plainToInstance(Env, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const details = errors
      .map((e) => Object.values(e.constraints ?? {}).join(', '))
      .join('; ');
    throw new Error(`Invalid environment: ${details}`);
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: env.APP_TIMEZONE }).format();
  } catch {
    throw new Error('Invalid APP_TIMEZONE: use an IANA timezone');
  }
  if (env.COUNTRY && !/^[A-Z]{2}$/i.test(env.COUNTRY))
    throw new Error('Invalid COUNTRY: use a two-letter country code');
  validateDatabaseSchema(env.DATABASE_SCHEMA);
  trustedProxies(env.TRUST_PROXY);
  corsOrigins(env.CORS_ORIGINS);
  return env;
}

/** Connection settings for `createDatabase`, from a reader of the validated env. */
export function databaseOptions(get: <K extends keyof Env>(key: K) => Env[K]) {
  return {
    host: get('DATABASE_HOST'),
    port: get('DATABASE_PORT'),
    user: get('DATABASE_USER'),
    password: get('DATABASE_PASSWORD'),
    database: get('DATABASE_NAME'),
    poolMax: get('DATABASE_POOL_MAX'),
    schema: get('DATABASE_SCHEMA'),
  };
}
