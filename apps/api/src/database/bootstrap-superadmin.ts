import { Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { hashPassword } from '../auth/domain/password.js';
import type { Db } from './database.types.js';

export interface BootstrapSuperadminConfig {
  email?: string;
  password?: string;
  name?: string;
}

/**
 * Creates the initial console superadmin once when `BOOTSTRAP_SUPERADMIN_EMAIL` and
 * `BOOTSTRAP_SUPERADMIN_PASSWORD` are configured and no console users exist yet.
 * Takes the same table lock as `deploy/bootstrap-superadmin.sql` and user mutations
 * so concurrent multi-replica boots never race.
 */
export async function bootstrapSuperadmin(
  db: Db,
  config: BootstrapSuperadminConfig,
  logger = new Logger('Bootstrap'),
): Promise<boolean> {
  const rawEmail = config.email?.trim() ?? '';
  const password = config.password ?? '';
  if (!rawEmail || !password) return false;

  const email = rawEmail.toLowerCase();
  const displayName = config.name?.trim() || 'Admin';

  return db.transaction().execute(async (trx) => {
    await sql`lock table users in share row exclusive mode`.execute(trx);

    const existing = await trx
      .selectFrom('users')
      .select('id')
      .limit(1)
      .executeTakeFirst();
    if (existing) {
      logger.log('Console users already exist; skipping superadmin bootstrap');
      return false;
    }

    const passwordHash = await hashPassword(password);
    const id = randomUUID();

    await trx
      .insertInto('users')
      .values({
        id,
        email,
        display_name: displayName,
        password_hash: passwordHash,
        role: 'superadmin',
        is_active: true,
        must_change_password: true,
      })
      .execute();

    await trx
      .insertInto('user_audit_events')
      .values({
        actor_id: id,
        target_user_id: id,
        action: 'user.bootstrap',
      })
      .execute();

    logger.log(`Bootstrapped initial superadmin account (${email})`);
    return true;
  });
}
