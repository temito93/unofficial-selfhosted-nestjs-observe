import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { sql } from 'kysely';
import { KYSELY, type Db } from '../database/database.types.js';
import { RequestBudget, type BudgetDecision } from './request-budget.js';

/** One atomic reservation shared by all pods, using the PostgreSQL clock. */
@Injectable()
export class PostgresRequestBudget extends RequestBudget {
  private readonly logger = new Logger('RequestBudget');
  constructor(@Inject(KYSELY) private readonly db: Db) {
    super();
  }

  async consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<BudgetDecision> {
    try {
      const { rows } = await sql<{
        allowed: boolean;
        retry_after_seconds: number;
      }>`
        with claimed as (
          insert into rate_limit_buckets as bucket (bucket_key, requests, expires_at)
          values (${key}, 1, statement_timestamp() + ${windowSeconds}::integer * interval '1 second')
          on conflict (bucket_key) do update set
            requests = case when bucket.expires_at <= statement_timestamp() then 1 else bucket.requests + 1 end,
            expires_at = case when bucket.expires_at <= statement_timestamp() then excluded.expires_at else bucket.expires_at end
          where bucket.expires_at <= statement_timestamp() or bucket.requests < ${limit}
          returning expires_at
        )
        select exists(select 1 from claimed) as allowed,
          coalesce((select greatest(1, ceil(extract(epoch from (expires_at - statement_timestamp()))))::integer
            from rate_limit_buckets where bucket_key = ${key}), ${windowSeconds}::integer) as retry_after_seconds
      `.execute(this.db);
      if (!rows[0]) throw new Error('Missing rate limit decision');
      return {
        allowed: rows[0].allowed,
        retryAfterSeconds: rows[0].allowed ? 0 : rows[0].retry_after_seconds,
      };
    } catch {
      this.logger.warn('Shared request budget storage is unavailable');
      throw new ServiceUnavailableException(
        'Request limit storage is temporarily unavailable',
      );
    }
  }

  async reset(key: string): Promise<void> {
    try {
      await this.db
        .deleteFrom('rate_limit_buckets')
        .where('bucket_key', '=', key)
        .execute();
    } catch {
      throw new ServiceUnavailableException(
        'Request limit storage is temporarily unavailable',
      );
    }
  }

  /** Bounded cleanup; other pods skip locked rows instead of processing the same batch. */
  @Cron(CronExpression.EVERY_HOUR)
  async cleanup(): Promise<void> {
    await sql`
      with expired as (
        select bucket_key from rate_limit_buckets
        where expires_at < statement_timestamp() - interval '1 hour'
        order by expires_at limit 1000 for update skip locked
      )
      delete from rate_limit_buckets as bucket using expired
      where bucket.bucket_key = expired.bucket_key
    `.execute(this.db);
  }
}
