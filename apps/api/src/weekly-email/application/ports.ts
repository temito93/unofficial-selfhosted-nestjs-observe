import type { ReportPeriod } from '../domain/period.js';
import type { ReportSnapshot } from '../domain/report.js';
export interface EmailSettings {
  recipients: string[];
  updatedAt: Date;
}
export interface SendClaim {
  id: string;
  token: string;
  recipient: string;
  attempts: number;
  snapshot: ReportSnapshot;
}
export type DeliveryStatus =
  'pending' | 'sending' | 'sent' | 'failed' | 'unknown' | 'cancelled';
export abstract class WeeklyEmailRepository {
  abstract settings(): Promise<EmailSettings>;
  abstract save(recipients: string[]): Promise<EmailSettings>;
  abstract exists(periodKey: string): Promise<boolean>;
  abstract prepare(snapshot: ReportSnapshot): Promise<void>;
  abstract claim(id: string): Promise<SendClaim | null>;
  abstract finish(
    claim: SendClaim,
    status: DeliveryStatus,
    code?: string,
  ): Promise<void>;
  abstract recoverAndClean(): Promise<void>;
}
export abstract class WeeklyReportReader {
  abstract read(period: ReportPeriod): Promise<ReportSnapshot>;
}
export abstract class WeeklyMailer {
  abstract send(claim: SendClaim): Promise<void>;
}
