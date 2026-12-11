import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { KYSELY, type Db } from '../database/database.types.js';
import type { BrowserOriginDto } from '../telemetry/requests/requests.dto.js';
import {
  findBrowserOriginsByTraceIds,
  normalizeTraceUuid,
} from './browser-trace-lookup.js';
import type {
  BrowserAppDto,
  BrowserErrorGroupDto,
  BrowserErrorOccurrenceDto,
  BrowserFrameDto,
  BrowserOverviewDto,
  BrowserRequestDto,
  BrowserRouteStatDto,
  BrowserVitalsDto,
} from './browser.dto.js';
import type { BrowserBatch } from './domain/browser-batch.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BrowserKey {
  id: string;
  enabled: boolean;
  allowedOrigins: string[];
}

interface AppRow {
  id: string;
  name: string;
  public_key: string;
  allowed_origins: string[];
  retention_days: number;
  enabled: boolean;
  created_at: Date;
  last_seen_at: Date | null;
}

const iso = (value: Date | string): string => new Date(value).toISOString();
const num = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

function toApp(row: AppRow): BrowserAppDto {
  return {
    id: row.id,
    name: row.name,
    publicKey: row.public_key,
    allowedOrigins: row.allowed_origins,
    retentionDays: row.retention_days,
    enabled: row.enabled,
    createdAt: iso(row.created_at),
    lastSeenAt: row.last_seen_at ? iso(row.last_seen_at) : null,
  };
}

const VITALS = sql<Record<string, unknown>>`json_build_object(
  'lcpMs', percentile_cont(0.75) within group (order by v.lcp_ms),
  'inpMs', percentile_cont(0.75) within group (order by v.inp_ms),
  'cls', percentile_cont(0.75) within group (order by v.cls),
  'fcpMs', percentile_cont(0.75) within group (order by v.fcp_ms),
  'ttfbMs', percentile_cont(0.75) within group (order by v.ttfb_ms),
  'loadMs', percentile_cont(0.75) within group (order by v.load_ms)
)`;

function toVitals(value: unknown): BrowserVitalsDto {
  const v = (value ?? {}) as Record<string, unknown>;
  return {
    lcpMs: num(v.lcpMs),
    inpMs: num(v.inpMs),
    cls: num(v.cls),
    fcpMs: num(v.fcpMs),
    ttfbMs: num(v.ttfbMs),
    loadMs: num(v.loadMs),
  };
}

const APP_COLUMNS = [
  'id',
  'name',
  'public_key',
  'allowed_origins',
  'retention_days',
  'enabled',
  'created_at',
  'last_seen_at',
] as const;

/** Browser apps, their beacons and the dashboard's queries over them. */
@Injectable()
export class BrowserRepository {
  constructor(@Inject(KYSELY) private readonly db: Db) {}

  async projectId(ref: string): Promise<string | null> {
    const row = await this.db
      .selectFrom('projects')
      .select('id')
      .where(UUID.test(ref) ? 'id' : 'slug', '=', ref)
      .executeTakeFirst();
    return row?.id ?? null;
  }

  async listApps(projectId: string): Promise<BrowserAppDto[]> {
    const rows = await this.db
      .selectFrom('browser_applications')
      .select(APP_COLUMNS)
      .where('project_id', '=', projectId)
      .orderBy('name')
      .execute();
    return rows.map(toApp);
  }

  async getApp(projectId: string, id: string): Promise<BrowserAppDto | null> {
    const row = await this.db
      .selectFrom('browser_applications')
      .select(APP_COLUMNS)
      .where('project_id', '=', projectId)
      .where('id', '=', id)
      .executeTakeFirst();
    return row ? toApp(row) : null;
  }

  async createApp(
    projectId: string,
    input: {
      name: string;
      publicKey: string;
      allowedOrigins: string[];
      retentionDays?: number;
    },
  ): Promise<BrowserAppDto> {
    const row = await this.db
      .insertInto('browser_applications')
      .values({
        project_id: projectId,
        name: input.name,
        public_key: input.publicKey,
        allowed_origins: input.allowedOrigins,
        retention_days: input.retentionDays,
      })
      .returning(APP_COLUMNS)
      .executeTakeFirstOrThrow();
    return toApp(row);
  }

  async updateApp(
    projectId: string,
    id: string,
    patch: {
      name?: string;
      publicKey?: string;
      allowedOrigins?: string[];
      retentionDays?: number;
      enabled?: boolean;
    },
  ): Promise<BrowserAppDto | null> {
    const values = {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.publicKey !== undefined ? { public_key: patch.publicKey } : {}),
      ...(patch.allowedOrigins !== undefined
        ? { allowed_origins: patch.allowedOrigins }
        : {}),
      ...(patch.retentionDays !== undefined
        ? { retention_days: patch.retentionDays }
        : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
    };
    if (!Object.keys(values).length) return this.getApp(projectId, id);
    const row = await this.db
      .updateTable('browser_applications')
      .set(values)
      .where('project_id', '=', projectId)
      .where('id', '=', id)
      .returning(APP_COLUMNS)
      .executeTakeFirst();
    return row ? toApp(row) : null;
  }

  /** Deletes the app and, by cascade, everything it sent. */
  async deleteApp(projectId: string, id: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('browser_applications')
      .where('project_id', '=', projectId)
      .where('id', '=', id)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }

  async findByKey(publicKey: string): Promise<BrowserKey | null> {
    const row = await this.db
      .selectFrom('browser_applications')
      .select(['id', 'enabled', 'allowed_origins'])
      .where('public_key', '=', publicKey)
      .executeTakeFirst();
    return row
      ? {
          id: row.id,
          enabled: row.enabled,
          allowedOrigins: row.allowed_origins,
        }
      : null;
  }

  /** Stores one sanitized beacon. Views and requests resent by the SDK are kept once. */
  async write(appId: string, batch: BrowserBatch): Promise<void> {
    const { context } = batch;
    await this.db.transaction().execute(async (trx) => {
      if (batch.views.length)
        await trx
          .insertInto('browser_views')
          .values(
            batch.views.map((view) => ({
              id: view.id,
              browser_application_id: appId,
              started_at: view.startedAt,
              session_id: context.sessionId,
              release: context.release,
              environment: context.environment,
              route: view.route,
              navigation: view.navigation,
              browser: context.browser,
              os: context.os,
              device: context.device,
              lcp_ms: view.lcpMs,
              inp_ms: view.inpMs,
              cls: view.cls,
              fcp_ms: view.fcpMs,
              ttfb_ms: view.ttfbMs,
              load_ms: view.loadMs,
              busy_ms: view.busyMs,
              request_count: view.requests.length,
              error_count: view.errorCount,
            })),
          )
          .onConflict((oc) => oc.column('id').doNothing())
          .execute();
      const requests = batch.views.flatMap((view) => view.requests);
      if (requests.length)
        await trx
          .insertInto('browser_requests')
          .values(
            requests.map((request) => ({
              browser_application_id: appId,
              view_id: request.viewId,
              span_id: request.spanId,
              trace_id: request.traceId,
              started_at: request.startedAt,
              route: request.route,
              name: request.name,
              method: request.method,
              host: request.host,
              status_code: request.statusCode,
              duration_ms: request.durationMs,
              propagated: request.propagated,
            })),
          )
          .onConflict((oc) =>
            oc.columns(['browser_application_id', 'span_id']).doNothing(),
          )
          .execute();
      if (batch.errors.length)
        await trx
          .insertInto('browser_errors')
          .values(
            batch.errors.map((error) => ({
              browser_application_id: appId,
              occurred_at: error.occurredAt,
              view_id: error.viewId,
              session_id: context.sessionId,
              release: context.release,
              environment: context.environment,
              route: error.route,
              class_name: error.className,
              message: error.message,
              handled: error.handled,
              frames: JSON.stringify(error.frames),
              causes: error.causes,
              fingerprint: error.fingerprint,
              browser: context.browser,
              os: context.os,
              device: context.device,
            })),
          )
          .execute();
      await trx
        .updateTable('browser_applications')
        .set({ last_seen_at: new Date() })
        .where('id', '=', appId)
        .execute();
    });
  }

  /** Deletes what each app keeps longer than its own retention. Returns rows deleted. */
  async purgeExpired(): Promise<number> {
    let deleted = 0;
    for (const table of [
      'browser_views',
      'browser_requests',
      'browser_errors',
    ] as const) {
      const result = await sql`delete from ${sql.table(table)} t
        using browser_applications a
        where a.id = t.browser_application_id
          and t.received_at < now() - make_interval(days => a.retention_days)`.execute(
        this.db,
      );
      deleted += Number(result.numAffectedRows ?? 0);
    }
    return deleted;
  }

  async overview(appId: string, hours: number): Promise<BrowserOverviewDto> {
    const since = sql`now() - make_interval(hours => ${hours})`;
    const views = await sql<{
      views: string;
      sessions: string;
      vitals: unknown;
    }>`select count(*) as views, count(distinct v.session_id) as sessions, ${VITALS} as vitals
      from browser_views v
      where v.browser_application_id = ${appId} and v.started_at >= ${since}`.execute(
      this.db,
    );
    const requests = await sql<{ total: string; failed: string }>`select
        count(*) as total,
        count(*) filter (where status_code is null or status_code = 0 or status_code >= 500) as failed
      from browser_requests
      where browser_application_id = ${appId} and started_at >= ${since}`.execute(
      this.db,
    );
    const errors = await sql<{ total: string }>`select count(*) as total
      from browser_errors
      where browser_application_id = ${appId} and occurred_at >= ${since}`.execute(
      this.db,
    );
    const row = views.rows[0];
    return {
      views: Number(row?.views ?? 0),
      sessions: Number(row?.sessions ?? 0),
      errors: Number(errors.rows[0]?.total ?? 0),
      requests: Number(requests.rows[0]?.total ?? 0),
      failedRequests: Number(requests.rows[0]?.failed ?? 0),
      vitals: toVitals(row?.vitals),
    };
  }

  async routes(appId: string, hours: number): Promise<BrowserRouteStatDto[]> {
    const result = await sql<{
      route: string;
      views: string;
      errors: string;
      vitals: unknown;
    }>`select v.route, count(*) as views, coalesce(sum(v.error_count), 0) as errors, ${VITALS} as vitals
      from browser_views v
      where v.browser_application_id = ${appId}
        and v.started_at >= now() - make_interval(hours => ${hours})
      group by v.route
      order by count(*) desc, v.route
      limit 100`.execute(this.db);
    return result.rows.map((row) => ({
      route: row.route,
      views: Number(row.views),
      errors: Number(row.errors),
      vitals: toVitals(row.vitals),
    }));
  }

  async errorGroups(
    appId: string,
    hours: number,
  ): Promise<BrowserErrorGroupDto[]> {
    const result = await sql<{
      fingerprint: string;
      class_name: string;
      message: string;
      count: string;
      sessions: string;
      first_seen_at: Date;
      last_seen_at: Date;
      route: string | null;
      release: string | null;
      frames: BrowserFrameDto[] | null;
    }>`select g.*, s.route, s.release, s.frames
      from (
        select fingerprint, min(class_name) as class_name, min(message) as message,
          count(*) as count, count(distinct session_id) as sessions,
          min(occurred_at) as first_seen_at, max(occurred_at) as last_seen_at
        from browser_errors
        where browser_application_id = ${appId}
          and occurred_at >= now() - make_interval(hours => ${hours})
        group by fingerprint
      ) g
      cross join lateral (
        select route, release, frames from browser_errors e
        where e.browser_application_id = ${appId} and e.fingerprint = g.fingerprint
        order by occurred_at desc limit 1
      ) s
      order by g.count desc, g.last_seen_at desc
      limit 100`.execute(this.db);
    return result.rows.map((row) => ({
      fingerprint: row.fingerprint,
      className: row.class_name,
      message: row.message,
      count: Number(row.count),
      sessions: Number(row.sessions),
      firstSeenAt: iso(row.first_seen_at),
      lastSeenAt: iso(row.last_seen_at),
      route: row.route,
      release: row.release,
      frames: row.frames ?? [],
    }));
  }

  async errorOccurrences(
    appId: string,
    fingerprint: string,
    hours: number,
  ): Promise<BrowserErrorOccurrenceDto[]> {
    const rows = await this.db
      .selectFrom('browser_errors')
      .selectAll()
      .where('browser_application_id', '=', appId)
      .where('fingerprint', '=', fingerprint)
      .where(
        'occurred_at',
        '>=',
        sql<Date>`now() - make_interval(hours => ${hours})`,
      )
      .orderBy('occurred_at', 'desc')
      .limit(50)
      .execute();
    return rows.map((row) => ({
      id: row.id,
      occurredAt: iso(row.occurred_at),
      viewId: row.view_id,
      route: row.route,
      release: row.release,
      environment: row.environment,
      handled: row.handled,
      browser: row.browser,
      os: row.os,
      device: row.device,
      causes: row.causes ?? [],
      frames: (row.frames as BrowserFrameDto[] | null) ?? [],
    }));
  }

  async findByTraceId(
    projectId: string,
    traceId: string,
  ): Promise<BrowserOriginDto[]> {
    const normalized = normalizeTraceUuid(traceId);
    if (!normalized) return [];
    const byTraceId = await findBrowserOriginsByTraceIds(this.db, projectId, [
      normalized,
    ]);
    return byTraceId.get(normalized) ?? [];
  }

  /**
   * Recent requests of the app, each with the backend request it reached: same trace
   * id, and the backend recorded this request's span id as its caller
   * (`trace.parent_span_id`). Only backend applications of the same project count.
   */
  async requests(
    projectId: string,
    appId: string,
    query: { hours: number; failed?: boolean; route?: string },
  ): Promise<BrowserRequestDto[]> {
    const result = await sql<{
      span_id: string;
      trace_id: string;
      view_id: string;
      started_at: Date;
      route: string;
      name: string;
      host: string | null;
      status_code: number | null;
      duration_ms: number;
      propagated: boolean;
      b_application_id: string | null;
      b_application_name: string | null;
      b_request_id: string | null;
      b_operation_id: string | null;
      b_status_code: number | null;
      b_duration_ms: number | null;
      b_called_at: Date | null;
    }>`select br.span_id, br.trace_id::text as trace_id, br.view_id::text as view_id,
        br.started_at, br.route, br.name, br.host, br.status_code, br.duration_ms, br.propagated,
        b.application_id as b_application_id, b.application_name as b_application_name,
        b.id as b_request_id, b.operation_id as b_operation_id, b.status_code as b_status_code,
        b.duration_ms as b_duration_ms, b.called_at as b_called_at
      from browser_requests br
      left join lateral (
        select r.application_id, a.name as application_name, r.id, r.operation_id,
          r.status_code, r.duration_ms, r.called_at
        from requests r
        join applications a on a.id = r.application_id and a.project_id = ${projectId}
        where br.propagated
          and r.trace_id = br.trace_id::text
          and r.tags ->> 'trace.parent_span_id' = br.span_id
          and r.called_at between br.started_at - interval '1 hour' and br.started_at + interval '1 hour'
        order by r.called_at
        limit 1
      ) b on true
      where br.browser_application_id = ${appId}
        and br.started_at >= now() - make_interval(hours => ${query.hours})
        ${query.failed ? sql`and (br.status_code is null or br.status_code = 0 or br.status_code >= 500)` : sql``}
        ${query.route ? sql`and br.route = ${query.route}` : sql``}
      order by br.started_at desc
      limit 200`.execute(this.db);
    return result.rows.map((row) => ({
      spanId: row.span_id,
      traceId: row.trace_id,
      viewId: row.view_id,
      startedAt: iso(row.started_at),
      route: row.route,
      name: row.name,
      host: row.host,
      statusCode: row.status_code,
      durationMs: Number(row.duration_ms),
      propagated: row.propagated,
      backend:
        row.b_request_id && row.b_application_id && row.b_called_at
          ? {
              applicationId: row.b_application_id,
              applicationName: row.b_application_name ?? '',
              requestId: row.b_request_id,
              operationId: row.b_operation_id ?? '',
              statusCode: row.b_status_code,
              durationMs: Number(row.b_duration_ms ?? 0),
              calledAt: iso(row.b_called_at),
            }
          : null,
    }));
  }
}
