import { describe, expect, it } from 'vitest';
import { formatSql } from './format-sql';

describe('formatSql', () => {
  it('breaks clauses, indents AND/OR, wraps wide column lists, and preserves placeholders', () => {
    const raw =
      'select "id", "payment_intent_id", "payment_attempt_id", "merchant_id", "merchant_account_id", "business_account_id", "application_id", "status", "created_at", "updated_at" from "payments"."payment_refunds" where ("payments"."payment_refunds"."status" in ($n) and "payments"."payment_refunds"."next_attempt_at" <= $4) order by "payments"."payment_refunds"."next_attempt_at" asc, "payments"."payment_refunds"."updated_at" asc, "payments"."payment_refunds"."id" asc limit $5';

    expect(formatSql(raw)).toBe(
      [
        'SELECT',
        '  "id", "payment_intent_id", "payment_attempt_id", "merchant_id",',
        '  "merchant_account_id", "business_account_id", "application_id", "status",',
        '  "created_at", "updated_at"',
        'FROM "payments"."payment_refunds"',
        'WHERE ("payments"."payment_refunds"."status" IN ($n) AND "payments"."payment_refunds"."next_attempt_at" <= $4)',
        'ORDER BY "payments"."payment_refunds"."next_attempt_at" ASC, "payments"."payment_refunds"."updated_at" ASC, "payments"."payment_refunds"."id" ASC',
        'LIMIT $5',
      ].join('\n'),
    );
  });

  it('formats top-level AND/OR and DML queries cleanly', () => {
    const update =
      'update "orders" set "status" = $1, "updated_at" = now() where "id" = $2 and "deleted_at" is null returning "id"';
    expect(formatSql(update)).toBe(
      [
        'UPDATE "orders"',
        'SET "status" = $1, "updated_at" = NOW()',
        'WHERE "id" = $2',
        '  AND "deleted_at" IS NULL',
        'RETURNING "id"',
      ].join('\n'),
    );

    const insert =
      'insert into "audit_logs" ("id", "action") values ($1, $2) on conflict do nothing';
    expect(formatSql(insert)).toBe(
      [
        'INSERT INTO "audit_logs" ("id", "action")',
        'VALUES ($1, $2)',
        'ON CONFLICT',
        'DO NOTHING',
      ].join('\n'),
    );
  });

  it('never alters string literals containing SQL keywords or commas', () => {
    const raw = `select 'select from where, and limit' from "notes" where "body" = 'order by 1'`;
    expect(formatSql(raw)).toBe(
      [
        `SELECT 'select from where, and limit'`,
        'FROM "notes"',
        `WHERE "body" = 'order by 1'`,
      ].join('\n'),
    );
  });
});
