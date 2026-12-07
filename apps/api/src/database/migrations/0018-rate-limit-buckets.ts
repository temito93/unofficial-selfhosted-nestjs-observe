import { sql, type Kysely } from 'kysely';

/** Shared login/ingest budgets; login keys contain an IP hash, never the raw address. */
export const rateLimitBuckets = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`
      create table rate_limit_buckets (
        bucket_key text primary key check (length(bucket_key) <= 96),
        requests integer not null check (requests > 0),
        expires_at timestamptz not null
      )
    `.execute(db);
    await sql`create index rate_limit_buckets_expiry_idx on rate_limit_buckets (expires_at)`.execute(
      db,
    );
  },
  async down(db: Kysely<unknown>): Promise<void> {
    await sql`drop table rate_limit_buckets`.execute(db);
  },
};
