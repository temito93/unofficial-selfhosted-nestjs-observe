import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import {
  KYSELY,
  type Database,
  type Db,
} from '../../database/database.types.js';
import { toPage, type Page } from '../../telemetry/common/cursor.js';
import {
  UsersRepository,
  type CreateUserRecord,
  type DeliverTemporaryPassword,
  type UserAuditEvent,
  type UserChanges,
  type UserListQuery,
} from '../application/ports.js';
import type { ConsoleUser, CredentialUser } from '../domain/user.js';
import {
  CREDENTIAL_USER_COLUMNS,
  PUBLIC_USER_COLUMNS,
  credentialFromRow,
  userFromRow,
} from './user-row.js';

@Injectable()
export class PostgresUsersRepository extends UsersRepository {
  constructor(@Inject(KYSELY) private readonly db: Db) {
    super();
  }
  async hasUsers(): Promise<boolean> {
    return (
      (await this.db
        .selectFrom('users')
        .select('id')
        .limit(1)
        .executeTakeFirst()) !== undefined
    );
  }
  async findByEmail(email: string): Promise<CredentialUser | null> {
    const row = await this.db
      .selectFrom('users')
      .select(CREDENTIAL_USER_COLUMNS)
      .where('email', '=', email)
      .executeTakeFirst();
    return row ? credentialFromRow(row) : null;
  }
  async findById(id: string): Promise<CredentialUser | null> {
    const row = await this.db
      .selectFrom('users')
      .select(CREDENTIAL_USER_COLUMNS)
      .where('id', '=', id)
      .executeTakeFirst();
    return row ? credentialFromRow(row) : null;
  }
  async list({ limit, cursor }: UserListQuery): Promise<Page<ConsoleUser>> {
    let query = this.db.selectFrom('users').select(PUBLIC_USER_COLUMNS);
    if (cursor)
      query = query.where(
        sql<boolean>`(created_at,id) < (${cursor.t},${cursor.id}::uuid)`,
      );
    const rows = await query
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .execute();
    return toPage(
      rows,
      limit,
      (row) => ({ t: row.created_at, id: row.id }),
      userFromRow,
    );
  }
  private async lockUsers(trx: Transaction<Database>): Promise<void> {
    // Security mutations take the same table lock first, avoiding last-superadmin races.
    await sql`lock table users in share row exclusive mode`.execute(trx);
  }
  private async actor(trx: Transaction<Database>, id: string): Promise<void> {
    const actor = await trx
      .selectFrom('users')
      .select(['role', 'is_active', 'must_change_password'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (
      !actor?.is_active ||
      actor.role !== 'superadmin' ||
      actor.must_change_password
    )
      throw new ForbiddenException('Superadmin access is required');
  }
  private async audit(
    trx: Transaction<Database>,
    actorId: string,
    targetId: string,
    action: string,
  ): Promise<void> {
    await trx
      .insertInto('user_audit_events')
      .values({ actor_id: actorId, target_user_id: targetId, action })
      .execute();
  }
  async create(
    actorId: string,
    user: CreateUserRecord,
    deliver: DeliverTemporaryPassword,
  ): Promise<ConsoleUser> {
    try {
      return await this.db.transaction().execute(async (trx) => {
        await this.lockUsers(trx);
        await this.actor(trx, actorId);
        const row = await trx
          .insertInto('users')
          .values({
            email: user.email,
            display_name: user.displayName,
            role: user.role,
            password_hash: user.passwordHash,
            is_active: true,
            must_change_password: true,
          })
          .returning(PUBLIC_USER_COLUMNS)
          .executeTakeFirstOrThrow();
        await this.audit(trx, actorId, row.id, 'user.created');
        await deliver(userFromRow(row));
        return userFromRow(row);
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === '23505'
      )
        throw new ConflictException('A user with this email already exists');
      throw error;
    }
  }
  async update(
    actorId: string,
    id: string,
    changes: UserChanges,
  ): Promise<ConsoleUser> {
    return this.db.transaction().execute(async (trx) => {
      await this.lockUsers(trx);
      await this.actor(trx, actorId);
      if (actorId === id)
        throw new ForbiddenException(
          'You cannot change your own role or active status',
        );
      const current = await trx
        .selectFrom('users')
        .select(PUBLIC_USER_COLUMNS)
        .where('id', '=', id)
        .executeTakeFirst();
      if (!current) throw new NotFoundException('User not found');
      const role = changes.role ?? current.role;
      const active = changes.isActive ?? current.is_active;
      if (
        current.role === 'superadmin' &&
        current.is_active &&
        (role !== 'superadmin' || !active)
      ) {
        const other = await trx
          .selectFrom('users')
          .select('id')
          .where('role', '=', 'superadmin')
          .where('is_active', '=', true)
          .where('id', '!=', id)
          .limit(1)
          .executeTakeFirst();
        if (!other)
          throw new BadRequestException(
            'The last active superadmin cannot be disabled or demoted',
          );
      }
      const row = await trx
        .updateTable('users')
        .set({ role, is_active: active, updated_at: sql`clock_timestamp()` })
        .where('id', '=', id)
        .returning(PUBLIC_USER_COLUMNS)
        .executeTakeFirstOrThrow();
      if (!active)
        await trx
          .deleteFrom('user_sessions')
          .where('user_id', '=', id)
          .execute();
      await this.audit(trx, actorId, id, 'user.updated');
      return userFromRow(row);
    });
  }
  async resetPassword(
    actorId: string,
    id: string,
    passwordHash: string,
    deliver: DeliverTemporaryPassword,
  ): Promise<ConsoleUser> {
    return this.db.transaction().execute(async (trx) => {
      await this.lockUsers(trx);
      await this.actor(trx, actorId);
      if (actorId === id)
        throw new BadRequestException(
          'Use Change password for your own account',
        );
      const row = await trx
        .updateTable('users')
        .set({
          password_hash: passwordHash,
          must_change_password: true,
          updated_at: sql`clock_timestamp()`,
        })
        .where('id', '=', id)
        .returning(PUBLIC_USER_COLUMNS)
        .executeTakeFirst();
      if (!row) throw new NotFoundException('User not found');
      await trx.deleteFrom('user_sessions').where('user_id', '=', id).execute();
      await this.audit(trx, actorId, id, 'user.password_reset');
      await deliver(userFromRow(row));
      return userFromRow(row);
    });
  }
  async changeOwnPassword(
    userId: string,
    sessionHash: string,
    expectedHash: string,
    newHash: string,
  ): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await this.lockUsers(trx);
      const liveSession = await trx
        .selectFrom('user_sessions')
        .select('token_hash')
        .where('token_hash', '=', sessionHash)
        .where('user_id', '=', userId)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', sql<Date>`statement_timestamp()`)
        .executeTakeFirst();
      if (!liveSession) throw new ForbiddenException('The session has ended');
      const updated = await trx
        .updateTable('users')
        .set({
          password_hash: newHash,
          must_change_password: false,
          updated_at: sql`clock_timestamp()`,
        })
        .where('id', '=', userId)
        .where('is_active', '=', true)
        .where('password_hash', '=', expectedHash)
        .returning('id')
        .executeTakeFirst();
      if (!updated)
        throw new ConflictException(
          'The account or password changed; sign in again',
        );
      await trx
        .deleteFrom('user_sessions')
        .where('user_id', '=', userId)
        .where('token_hash', '!=', sessionHash)
        .execute();
      await this.audit(trx, userId, userId, 'user.password_changed');
    });
  }
  async auditList({
    limit,
    cursor,
  }: UserListQuery): Promise<Page<UserAuditEvent>> {
    let query = this.db
      .selectFrom('user_audit_events')
      .select(['id', 'actor_id', 'target_user_id', 'action', 'created_at']);
    if (cursor)
      query = query.where(
        sql<boolean>`(created_at,id) < (${cursor.t},${cursor.id}::uuid)`,
      );
    const rows = await query
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .execute();
    return toPage(
      rows,
      limit,
      (row) => ({ t: row.created_at, id: row.id }),
      (row) => ({
        id: row.id,
        actorId: row.actor_id,
        targetUserId: row.target_user_id,
        action: row.action,
        createdAt: row.created_at,
      }),
    );
  }
}
