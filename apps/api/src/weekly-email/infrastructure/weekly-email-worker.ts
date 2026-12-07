import {
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  parseCronItems,
  run,
  Logger as WorkerLogger,
  type Runner,
} from 'graphile-worker';
import pg from 'pg';
import { databaseOptions, type Env } from '../../config/env.js';
import { databaseSearchPath } from '../../database/schema.js';
import { WeeklyEmailRepository } from '../application/ports.js';
import { WeeklyEmailService } from '../application/weekly-email.service.js';
import { WeeklyEmailConfig } from '../weekly-email.config.js';
@Injectable()
export class WeeklyEmailWorker
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly logger = new Logger(WeeklyEmailWorker.name);
  private runner: Runner | undefined;
  private pool: pg.Pool | undefined;
  private stopping = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private starting: Promise<void> | undefined;
  constructor(
    private readonly config: WeeklyEmailConfig,
    private readonly env: ConfigService<Env, true>,
    private readonly reports: WeeklyEmailService,
    private readonly repository: WeeklyEmailRepository,
  ) {}
  async onApplicationBootstrap() {
    if (this.config.workerEnabled) {
      this.starting = this.start();
      await this.starting;
    }
  }
  private async start() {
    if (this.stopping) return;
    try {
      const {
        poolMax: _poolMax,
        schema,
        ...database
      } = databaseOptions((key) => this.env.get(key, { infer: true }));
      this.pool = new pg.Pool({
        ...database,
        options: databaseSearchPath(schema),
        max: 3,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 30000,
        application_name: 'observe-weekly-email-worker',
      });
      this.pool.on('connect', (client) => {
        client.on('error', () =>
          this.logger.error({ event: 'weekly_email_worker_client_error' }),
        );
      });
      this.pool.on('error', () =>
        this.logger.error({ event: 'weekly_email_worker_pool_error' }),
      );
      this.runner = await run({
        pgPool: this.pool,
        concurrency: 1,
        pollInterval: 1000,
        noHandleSignals: true,
        logger: new WorkerLogger((scope) => (level) => {
          if (level === 'error' || level === 'warning')
            this.logger.warn({
              event: 'weekly_email_worker_event',
              level,
              scope: scope.label,
              jobId: scope.jobId,
            });
        }),
        parsedCronItems: parseCronItems([
          {
            task: 'prepare_weekly_email',
            match: '*/10 * * * *',
            identifier: 'weekly-email-local-clock-v1',
            options: {
              backfillPeriod: 600000,
              maxAttempts: 3,
              queueName: 'weekly_email_prepare',
            },
          },
          {
            task: 'weekly_email_maintenance',
            match: '7 * * * *',
            identifier: 'weekly-email-maintenance-v1',
            options: { maxAttempts: 3, queueName: 'weekly_email_maintenance' },
          },
        ]),
        taskList: {
          prepare_weekly_email: async () => this.reports.tick(),
          send_weekly_email: async (payload) => {
            if (
              !payload ||
              typeof payload !== 'object' ||
              !('deliveryId' in payload) ||
              typeof payload.deliveryId !== 'string' ||
              !/^[0-9a-f-]{36}$/i.test(payload.deliveryId)
            )
              throw new Error('INVALID_WEEKLY_EMAIL_JOB');
            await this.reports.dispatch(payload.deliveryId);
          },
          weekly_email_maintenance: async () =>
            this.repository.recoverAndClean(),
        },
      });
      void this.runner.promise.catch(() => {
        if (!this.stopping)
          this.logger.error({ event: 'weekly_email_worker_stopped' });
      });
      await this.runner.addJob(
        'prepare_weekly_email',
        {},
        {
          jobKey: 'weekly-email-startup',
          queueName: 'weekly_email_prepare',
          maxAttempts: 3,
        },
      );
      await this.runner.addJob(
        'weekly_email_maintenance',
        {},
        {
          jobKey: 'weekly-email-startup-maintenance',
          queueName: 'weekly_email_maintenance',
          maxAttempts: 3,
        },
      );
      this.logger.log({
        event: 'weekly_email_worker_ready',
        timeZone: this.config.timeZone,
        country: this.config.country,
      });
    } catch {
      this.logger.error({
        event: 'weekly_email_worker_start_failed',
        retrySeconds: 30,
      });
      if (this.runner) await this.runner.stop().catch(() => {});
      this.runner = undefined;
      if (this.pool) await this.pool.end().catch(() => {});
      this.pool = undefined;
      if (!this.stopping) {
        this.retry = setTimeout(() => {
          this.starting = this.start();
        }, 30000);
        this.retry.unref();
      }
    }
  }
  async beforeApplicationShutdown() {
    this.stopping = true;
    if (this.retry) clearTimeout(this.retry);
    await this.starting;
    await this.runner?.stop();
    await this.pool?.end();
  }
}
