import { Module } from '@nestjs/common';
import {
  WeeklyEmailRepository,
  WeeklyMailer,
  WeeklyReportReader,
} from './application/ports.js';
import {
  WEEKLY_EMAIL_CONFIG,
  WeeklyEmailService,
} from './application/weekly-email.service.js';
import { WeeklyEmailController } from './http/weekly-email.controller.js';
import { PostgresReportReader } from './infrastructure/postgres-report-reader.js';
import { PostgresWeeklyEmailRepository } from './infrastructure/postgres-weekly-email.repository.js';
import { SmtpWeeklyMailer } from './infrastructure/smtp-mailer.js';
import { WeeklyEmailWorker } from './infrastructure/weekly-email-worker.js';
import { WeeklyEmailConfig } from './weekly-email.config.js';
@Module({
  controllers: [WeeklyEmailController],
  providers: [
    WeeklyEmailConfig,
    { provide: WEEKLY_EMAIL_CONFIG, useExisting: WeeklyEmailConfig },
    { provide: WeeklyEmailRepository, useClass: PostgresWeeklyEmailRepository },
    { provide: WeeklyReportReader, useClass: PostgresReportReader },
    { provide: WeeklyMailer, useClass: SmtpWeeklyMailer },
    WeeklyEmailService,
    WeeklyEmailWorker,
  ],
})
export class WeeklyEmailModule {}
