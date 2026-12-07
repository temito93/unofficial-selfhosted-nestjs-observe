import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { sql } from 'kysely';
import { KYSELY, type Db } from '../../database/database.types.js';
import { userFromRow } from '../../users/infrastructure/user-row.js';
import { SessionsRepository } from '../application/ports.js';
import type { UserSession } from '../domain/user-session.js';

@Injectable()
export class PostgresSessionsRepository extends SessionsRepository {
  constructor(@Inject(KYSELY) private readonly db: Db) {
    super();
  }
  async create(
    userId: string,
    expectedPasswordHash: string,
    tokenHash: string,
    maxAgeSeconds: number,
  ): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const user = await trx
        .selectFrom('users')
        .select(['id', 'is_active', 'password_hash'])
        .where('id', '=', userId)
        .forUpdate()
        .executeTakeFirst();
      if (!user?.is_active || user.password_hash !== expectedPasswordHash)
        throw new UnauthorizedException('Invalid email or password');
      await trx
        .insertInto('user_sessions')
        .values({
          user_id: userId,
          token_hash: tokenHash,
          expires_at: sql<Date>`statement_timestamp()+${maxAgeSeconds}::integer*interval '1 second'`,
          revoked_at: null,
        })
        .execute();
      // Valid-login traffic cannot grow sessions without a bound.
      await sql`delete from user_sessions where token_hash in (
        select token_hash from (select token_hash,row_number() over(order by created_at desc,token_hash desc) as position
          from user_sessions where user_id=${userId}::uuid) as ranked where position>20
      )`.execute(trx);
    });
  }
  async find(tokenHash: string): Promise<UserSession | null> {
    const row = await this.db
      .selectFrom('user_sessions as s')
      .innerJoin('users as u', 'u.id', 's.user_id')
      .innerJoin('auth_settings as a', (join) => join.on('a.id', '=', 1))
      .select([
        'u.id',
        'u.email',
        'u.display_name',
        'u.role',
        'u.is_active',
        'u.must_change_password',
        'u.created_at',
        'u.updated_at',
        's.created_at as session_created_at',
        's.expires_at',
      ])
      .where('s.token_hash', '=', tokenHash)
      .where('s.revoked_at', 'is', null)
      .where('u.is_active', '=', true)
      .where('s.expires_at', '>', sql<Date>`statement_timestamp()`)
      .where(
        sql<boolean>`s.created_at+a.session_days*interval '1 day'>statement_timestamp()`,
      )
      .executeTakeFirst();
    return row
      ? {
          tokenHash,
          user: userFromRow(row),
          createdAt: row.session_created_at,
          expiresAt: row.expires_at,
        }
      : null;
  }
  async revoke(tokenHash: string): Promise<void> {
    await this.db
      .deleteFrom('user_sessions')
      .where('token_hash', '=', tokenHash)
      .execute();
  }
  async revokeOthers(userId: string, keepTokenHash: string): Promise<void> {
    await this.db
      .deleteFrom('user_sessions')
      .where('user_id', '=', userId)
      .where('token_hash', '!=', keepTokenHash)
      .execute();
  }
  @Cron(CronExpression.EVERY_HOUR)
  async cleanup(): Promise<void> {
    await sql`with expired as (
      select token_hash from user_sessions where expires_at<statement_timestamp() or revoked_at is not null
      order by expires_at limit 1000 for update skip locked
    ) delete from user_sessions as s using expired where s.token_hash=expired.token_hash`.execute(
      this.db,
    );
  }
}
