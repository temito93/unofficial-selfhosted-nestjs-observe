import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BrowserRepository } from './browser.repository.js';

/** Deletes browser views, requests and errors older than each app's retention: at boot, then hourly. */
@Injectable()
export class BrowserRetentionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(BrowserRetentionService.name);
  private running = false;

  constructor(private readonly repository: BrowserRepository) {}

  onApplicationBootstrap(): void {
    void this.run();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async run(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const deleted = await this.repository.purgeExpired();
      if (deleted > 0)
        this.logger.log(`Deleted ${deleted} expired browser records`);
      return deleted;
    } catch (error) {
      this.logger.error(
        'Browser retention failed',
        error instanceof Error ? error.stack : String(error),
      );
      return 0;
    } finally {
      this.running = false;
    }
  }
}
