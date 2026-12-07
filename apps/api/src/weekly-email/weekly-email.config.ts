import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { readMailConfig } from '../mail/smtp.js';
import { mailReadiness, type MailConfig } from './domain/smtp-config.js';
@Injectable()
export class WeeklyEmailConfig {
  readonly mail: MailConfig;
  readonly timeZone: string;
  readonly country: string;
  readonly workerEnabled: boolean;
  constructor(config: ConfigService<Env, true>) {
    this.timeZone = config.get('APP_TIMEZONE', { infer: true });
    this.country = config.get('COUNTRY', { infer: true }).toUpperCase();
    this.workerEnabled = config.get('WEEKLY_EMAIL_WORKER_ENABLED', {
      infer: true,
    });
    this.mail = readMailConfig((key) => config.get(key, { infer: true }));
  }
  ready() {
    return mailReadiness(this.mail) === 'ready';
  }
}
