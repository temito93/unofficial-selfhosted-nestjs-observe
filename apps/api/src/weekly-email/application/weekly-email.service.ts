import { Inject, Injectable, Logger } from '@nestjs/common';
import { reportingPeriod } from '../domain/period.js';
import { deliveryOutcome } from '../domain/smtp-config.js';
import {
  WeeklyEmailRepository,
  WeeklyMailer,
  WeeklyReportReader,
} from './ports.js';
export const WEEKLY_EMAIL_CONFIG = Symbol('WEEKLY_EMAIL_CONFIG');
export interface ReportConfig {
  timeZone: string;
  country: string;
  ready(): boolean;
}
@Injectable()
export class WeeklyEmailService {
  private readonly logger = new Logger(WeeklyEmailService.name);
  constructor(
    private readonly repository: WeeklyEmailRepository,
    private readonly reader: WeeklyReportReader,
    private readonly mailer: WeeklyMailer,
    @Inject(WEEKLY_EMAIL_CONFIG) private readonly config: ReportConfig,
  ) {}
  async tick(now = new Date()): Promise<void> {
    const settings = await this.repository.settings();
    if (!settings.recipients.length || !this.config.ready()) return;
    const period = reportingPeriod(
      now,
      this.config.timeZone,
      this.config.country,
      true,
    );
    if (!period || (await this.repository.exists(period.key))) return;
    await this.repository.prepare(await this.reader.read(period));
  }
  async dispatch(id: string): Promise<void> {
    if (!this.config.ready()) throw new Error('WEEKLY_EMAIL_NOT_CONFIGURED');
    const claim = await this.repository.claim(id);
    if (!claim) return;
    try {
      await this.mailer.send(claim);
    } catch (error) {
      const outcome = deliveryOutcome(error);
      const retry = outcome === 'retryable' && claim.attempts < 3;
      await this.repository.finish(
        claim,
        retry ? 'pending' : outcome === 'unknown' ? 'unknown' : 'failed',
        outcome === 'unknown'
          ? 'SMTP_OUTCOME_UNKNOWN'
          : outcome === 'retryable'
            ? 'SMTP_RETRYABLE'
            : 'SMTP_REJECTED',
      );
      this.logger.warn({
        event: 'weekly_email_delivery_failed',
        deliveryId: id,
        outcome,
        attempt: claim.attempts,
      });
      if (retry) throw new Error('WEEKLY_EMAIL_RETRYABLE');
      return;
    }
    // If this write fails, the claim remains sending. Recovery marks it unknown, never sends it blindly again.
    await this.repository.finish(claim, 'sent');
    this.logger.log({ event: 'weekly_email_accepted', deliveryId: id });
  }
}
