import { sql, type Kysely } from 'kysely';

/**
 * Real-user monitoring from @nestjs/observe-browser 0.1.2 (see docs/browser.md).
 *
 * A browser application has its own public key (`pk_…`, shipped in the bundle; it only
 * allows posting beacons) and the exact origins allowed to post with it. The backend
 * API keys never reach a browser. Views, the view's fetch/XHR requests and errors are
 * stored from an allowlist (see browser-batch.ts) and kept for the app's own
 * `retention_days`; deleting the app deletes them (cascade).
 *
 * `browser_requests` is the join to the backend: a request carried `traceparent`
 * (`00-<trace>-<span_id>-01`), and the backend request it reached has
 * `trace_id = <trace>` and tag `trace.parent_span_id = <span_id>`.
 */
export const browser = {
  async up(db: Kysely<unknown>): Promise<void> {
    for (const statement of [
      sql`create table browser_applications (
         id uuid primary key default uuidv7(),
         project_id uuid not null references projects (id) on delete cascade,
         name text not null check (length(name) between 1 and 100),
         public_key text not null unique check (public_key ~ '^pk_[A-Za-z0-9]{32}$'),
         allowed_origins text[] not null default '{}' check (cardinality(allowed_origins) <= 20),
         retention_days integer not null default 14 check (retention_days between 1 and 90),
         enabled boolean not null default true,
         created_at timestamptz not null default now(),
         last_seen_at timestamptz,
         unique (project_id, name)
       )`,
      sql`create table browser_views (
         id uuid primary key,
         browser_application_id uuid not null references browser_applications (id) on delete cascade,
         received_at timestamptz not null default now(),
         started_at timestamptz not null,
         session_id text not null,
         release text,
         environment text,
         route text not null,
         navigation text not null,
         browser text,
         os text,
         device text,
         lcp_ms double precision,
         inp_ms double precision,
         cls double precision,
         fcp_ms double precision,
         ttfb_ms double precision,
         load_ms double precision,
         busy_ms double precision,
         request_count integer not null default 0,
         error_count integer not null default 0
       )`,
      sql`create index browser_views_app_started_idx on browser_views (browser_application_id, started_at desc)`,
      sql`create index browser_views_received_idx on browser_views (received_at)`,
      sql`create table browser_requests (
         browser_application_id uuid not null references browser_applications (id) on delete cascade,
         view_id uuid not null,
         span_id text not null check (span_id ~ '^[0-9a-f]{16}$'),
         trace_id uuid not null,
         received_at timestamptz not null default now(),
         started_at timestamptz not null,
         route text not null,
         name text not null,
         method text,
         host text,
         status_code smallint,
         duration_ms double precision not null,
         propagated boolean not null,
         primary key (browser_application_id, span_id)
       )`,
      sql`create index browser_requests_app_started_idx on browser_requests (browser_application_id, started_at desc)`,
      sql`create index browser_requests_trace_idx on browser_requests (trace_id)`,
      sql`create index browser_requests_received_idx on browser_requests (received_at)`,
      sql`create table browser_errors (
         id uuid primary key default uuidv7(),
         browser_application_id uuid not null references browser_applications (id) on delete cascade,
         received_at timestamptz not null default now(),
         occurred_at timestamptz not null,
         view_id uuid,
         session_id text not null,
         release text,
         environment text,
         route text,
         class_name text not null,
         message text not null,
         handled boolean not null,
         frames jsonb,
         causes text[],
         fingerprint text not null,
         browser text,
         os text,
         device text
       )`,
      sql`create index browser_errors_app_occurred_idx on browser_errors (browser_application_id, occurred_at desc)`,
      sql`create index browser_errors_app_fingerprint_idx on browser_errors (browser_application_id, fingerprint, occurred_at desc)`,
      sql`create index browser_errors_received_idx on browser_errors (received_at)`,
      // Backend requests reached from a browser request, by the caller's span id.
      sql`create index requests_parent_span_idx on requests ((tags ->> 'trace.parent_span_id')) where tags ? 'trace.parent_span_id'`,
    ])
      await statement.execute(db);
  },
  async down(db: Kysely<unknown>): Promise<void> {
    await sql`drop index if exists requests_parent_span_idx`.execute(db);
    await sql`drop table if exists browser_errors, browser_requests, browser_views, browser_applications`.execute(
      db,
    );
  },
};
