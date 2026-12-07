import { sql, type Kysely } from 'kysely';
export const weeklyEmail = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`create table weekly_email_settings(id smallint primary key default 1 check(id=1),recipients text[] not null default '{}',updated_at timestamptz not null default clock_timestamp(),check(cardinality(recipients)<=20))`.execute(
      db,
    );
    await sql`insert into weekly_email_settings(id) values(1)`.execute(db);
    await sql`create table weekly_email_reports(id uuid primary key default gen_random_uuid(),period_key date not null unique,snapshot jsonb not null,created_at timestamptz not null default clock_timestamp())`.execute(
      db,
    );
    await sql`create index weekly_email_reports_created_idx on weekly_email_reports(created_at)`.execute(
      db,
    );
    await sql`create table weekly_email_deliveries(id uuid primary key default gen_random_uuid(),report_id uuid not null references weekly_email_reports(id) on delete cascade,recipient text not null,status text not null default 'pending' check(status in ('pending','sending','sent','failed','unknown','cancelled')),attempts smallint not null default 0 check(attempts between 0 and 3),claim_token uuid,claimed_at timestamptz,sent_at timestamptz,failure_code text,updated_at timestamptz not null default clock_timestamp(),unique(report_id,recipient))`.execute(
      db,
    );
    await sql`create index weekly_email_deliveries_pending_idx on weekly_email_deliveries(status,updated_at)`.execute(
      db,
    );
  },
  async down(db: Kysely<unknown>): Promise<void> {
    await sql`drop table weekly_email_deliveries`.execute(db);
    await sql`drop table weekly_email_reports`.execute(db);
    await sql`drop table weekly_email_settings`.execute(db);
  },
};
