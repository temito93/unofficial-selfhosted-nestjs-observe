import type { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { verifyPassword } from '../auth/domain/password.js';
import { bootstrapSuperadmin } from './bootstrap-superadmin.js';
import type { Db } from './database.types.js';

interface RecordedInsert {
  table: string;
  values: Record<string, unknown>;
}

function createFakeDb(options: { existingUserId?: string } = {}) {
  const rawQueries: string[] = [];
  const inserts: RecordedInsert[] = [];
  let transactionCalls = 0;

  const trx = {
    getExecutor: () => ({
      executeQuery: async (compiled: { sql: string }) => {
        rawQueries.push(compiled.sql);
        return { rows: [] };
      },
      transformQuery: (node: unknown) => node,
      compileQuery: (node: unknown) => node,
    }),
    selectFrom: () => ({
      select: () => ({
        limit: () => ({
          executeTakeFirst: async () =>
            options.existingUserId ? { id: options.existingUserId } : undefined,
        }),
      }),
    }),
    insertInto: (table: string) => ({
      values: (values: Record<string, unknown>) => ({
        execute: async () => {
          inserts.push({ table, values });
        },
      }),
    }),
  };

  // Kysely `sql\`...\`.execute(trx)` calls `trx.executeQuery(...)` directly when passed
  // a QueryExecutorProvider; attach `executeQuery` and `compileQuery` to mirror Transaction.
  const executorTrx = {
    ...trx,
    compileQuery: (node: { sql?: string }) => ({ sql: node.sql ?? '' }),
    executeQuery: async (compiled: { sql?: string }) => {
      rawQueries.push(compiled.sql ?? '');
      return { rows: [] };
    },
  };

  const db = {
    transaction: () => ({
      execute: async (fn: (t: unknown) => Promise<unknown>) => {
        transactionCalls += 1;
        return fn(executorTrx);
      },
    }),
  } as unknown as Db;

  return {
    db,
    rawQueries,
    inserts,
    get transactionCalls() {
      return transactionCalls;
    },
  };
}

function createFakeLogger() {
  return {
    log: vi.fn(),
  } as unknown as Logger;
}

describe('bootstrapSuperadmin', () => {
  it('returns false without touching the database when credentials are unset', async () => {
    const fake = createFakeDb();
    const logger = createFakeLogger();

    await expect(bootstrapSuperadmin(fake.db, {}, logger)).resolves.toBe(false);
    await expect(
      bootstrapSuperadmin(
        fake.db,
        { email: '   ', password: 'StrongPassword123!' },
        logger,
      ),
    ).resolves.toBe(false);
    await expect(
      bootstrapSuperadmin(
        fake.db,
        { email: 'admin@example.com', password: '' },
        logger,
      ),
    ).resolves.toBe(false);

    expect(fake.transactionCalls).toBe(0);
    expect(fake.inserts).toEqual([]);
  });

  it('skips creation and does not overwrite when a console user already exists', async () => {
    const fake = createFakeDb({ existingUserId: 'existing-user-id' });
    const logger = createFakeLogger();

    const created = await bootstrapSuperadmin(
      fake.db,
      {
        email: 'Admin@Example.com',
        password: 'StrongPassword123!',
        name: 'Custom Name',
      },
      logger,
    );

    expect(created).toBe(false);
    expect(fake.transactionCalls).toBe(1);
    expect(fake.inserts).toEqual([]);
    expect(logger.log).toHaveBeenCalledWith(
      'Console users already exist; skipping superadmin bootstrap',
    );
  });

  it('locks users, hashes password with scrypt, and inserts superadmin + audit event', async () => {
    const fake = createFakeDb();
    const logger = createFakeLogger();
    const password = 'StrongPassword123!';

    const created = await bootstrapSuperadmin(
      fake.db,
      {
        email: '  Admin.User@Example.COM ',
        password,
      },
      logger,
    );

    expect(created).toBe(true);
    expect(fake.inserts).toHaveLength(2);

    const userInsert = fake.inserts[0];
    expect(userInsert.table).toBe('users');
    expect(userInsert.values.email).toBe('admin.user@example.com');
    expect(userInsert.values.display_name).toBe('Admin');
    expect(userInsert.values.role).toBe('superadmin');
    expect(userInsert.values.is_active).toBe(true);
    expect(userInsert.values.must_change_password).toBe(true);
    expect(typeof userInsert.values.id).toBe('string');

    const passwordHash = String(userInsert.values.password_hash);
    expect(passwordHash.startsWith('scrypt$32768$8$1$')).toBe(true);
    await expect(verifyPassword(password, passwordHash)).resolves.toBe(true);

    const auditInsert = fake.inserts[1];
    expect(auditInsert.table).toBe('user_audit_events');
    expect(auditInsert.values).toEqual({
      actor_id: userInsert.values.id,
      target_user_id: userInsert.values.id,
      action: 'user.bootstrap',
    });

    const logged = vi.mocked(logger.log).mock.calls.flat().join(' ');
    expect(logged).toContain('admin.user@example.com');
    expect(logged).not.toContain(password);
    expect(logged).not.toContain(passwordHash);
  });

  it('uses custom display name when provided', async () => {
    const fake = createFakeDb();
    const logger = createFakeLogger();

    const created = await bootstrapSuperadmin(
      fake.db,
      {
        email: 'ops@example.com',
        password: 'StrongPassword123!',
        name: '  Ops Superadmin  ',
      },
      logger,
    );

    expect(created).toBe(true);
    expect(fake.inserts[0].values.display_name).toBe('Ops Superadmin');
  });
});
