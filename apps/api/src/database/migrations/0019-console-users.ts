import { sql, type Kysely } from 'kysely';

/** Individual console accounts. Existing telemetry and ingest keys are untouched. */
export const consoleUsers = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`create table users (
      id uuid primary key default gen_random_uuid(),
      email text not null unique check (email = lower(btrim(email)) and length(email) between 3 and 254),
      display_name text not null check (length(display_name) between 1 and 100),
      password_hash text not null,
      role text not null check (role in ('superadmin','admin','viewer')),
      is_active boolean not null default true,
      must_change_password boolean not null default true,
      created_at timestamptz not null default clock_timestamp(),
      updated_at timestamptz not null default clock_timestamp()
    )`.execute(db);
    await sql`create index users_created_idx on users (created_at desc, id desc)`.execute(
      db,
    );
    await sql`create table user_sessions (
      token_hash text primary key check (length(token_hash) = 64),
      user_id uuid not null references users(id) on delete cascade,
      created_at timestamptz not null default clock_timestamp(),
      expires_at timestamptz not null,
      revoked_at timestamptz
    )`.execute(db);
    await sql`create index user_sessions_user_idx on user_sessions (user_id, created_at desc, token_hash)`.execute(
      db,
    );
    await sql`create index user_sessions_expiry_idx on user_sessions (expires_at)`.execute(
      db,
    );
    await sql`create table user_audit_events (
      id uuid primary key default gen_random_uuid(),
      actor_id uuid references users(id) on delete set null,
      target_user_id uuid references users(id) on delete set null,
      action text not null,
      created_at timestamptz not null default clock_timestamp()
    )`.execute(db);
    await sql`create index user_audit_events_created_idx on user_audit_events (created_at desc, id desc)`.execute(
      db,
    );
  },
  async down(db: Kysely<unknown>): Promise<void> {
    await sql`drop table user_audit_events`.execute(db);
    await sql`drop table user_sessions`.execute(db);
    await sql`drop table users`.execute(db);
  },
};
