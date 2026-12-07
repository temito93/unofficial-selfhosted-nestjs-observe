import { sql, type Kysely } from 'kysely';

/**
 * The error group's sample (its most recent occurrence) gains the source context the
 * agent captured with it, the version that produced it and the execution it came
 * from. They are replaced together with `stack`, so a group seen across releases
 * never pairs one release's stack with another release's code. Nullable without
 * defaults: a catalog-only change, and groups sampled before it keep null.
 */
export const errorGroupSample = {
  async up(db: Kysely<unknown>): Promise<void> {
    await sql`alter table error_groups
      add column service_version text,
      add column code_frames jsonb,
      add column sample_execution_id uuid,
      add column sample_trace_id text`.execute(db);
  },
  async down(db: Kysely<unknown>): Promise<void> {
    await sql`alter table error_groups
      drop column sample_trace_id,
      drop column sample_execution_id,
      drop column code_frames,
      drop column service_version`.execute(db);
  },
};
