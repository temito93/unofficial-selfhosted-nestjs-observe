import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import { KYSELY, type Db } from '../../database/database.types.js';
import {
  WeeklyEmailRepository,
  type DeliveryStatus,
  type EmailSettings,
  type SendClaim,
} from '../application/ports.js';
import type { ReportSnapshot } from '../domain/report.js';
type SettingsRow = { recipients: string[]; updated_at: Date };
const settings = (row: SettingsRow): EmailSettings => ({
  recipients: row.recipients,
  updatedAt: row.updated_at,
});
@Injectable()
export class PostgresWeeklyEmailRepository extends WeeklyEmailRepository {
  constructor(@Inject(KYSELY) private readonly db: Db) {
    super();
  }
  async settings() {
    const { rows } =
      await sql<SettingsRow>`select recipients,updated_at from weekly_email_settings where id=1`.execute(
        this.db,
      );
    return settings(rows[0]);
  }
  async save(recipients: string[]) {
    return this.db.transaction().execute(async (trx) => {
      const { rows } =
        await sql<SettingsRow>`update weekly_email_settings set recipients=${recipients}::text[],updated_at=clock_timestamp() where id=1 returning recipients,updated_at`.execute(
          trx,
        );
      await sql`update weekly_email_deliveries set status='cancelled',failure_code='RECIPIENT_REMOVED',updated_at=clock_timestamp() where status='pending' and not(recipient=any(${recipients}::text[]))`.execute(
        trx,
      );
      return settings(rows[0]);
    });
  }
  async exists(periodKey: string) {
    return (
      (
        await sql`select 1 from weekly_email_reports where period_key=${periodKey}::date`.execute(
          this.db,
        )
      ).rows.length > 0
    );
  }
  async prepare(snapshot: ReportSnapshot) {
    await this.db.transaction().execute(async (trx) => {
      const { rows: config } =
        await sql<SettingsRow>`select recipients,updated_at from weekly_email_settings where id=1 for update`.execute(
          trx,
        );
      if (!config[0].recipients.length) return;
      const { rows } = await sql<{
        id: string;
      }>`insert into weekly_email_reports(period_key,snapshot) values(${snapshot.period.key}::date,${JSON.stringify(snapshot)}::jsonb) on conflict(period_key) do nothing returning id`.execute(
        trx,
      );
      if (!rows.length) return;
      for (const recipient of config[0].recipients) {
        const id = randomUUID();
        await sql`insert into weekly_email_deliveries(id,report_id,recipient) values(${id}::uuid,${rows[0].id}::uuid,${recipient})`.execute(
          trx,
        );
        await sql`select graphile_worker.add_job('send_weekly_email',${JSON.stringify({ deliveryId: id })}::json,job_key:=${'weekly-email:' + id},queue_name:='weekly_email_smtp',max_attempts:=3)`.execute(
          trx,
        );
      }
    });
  }
  async claim(id: string): Promise<SendClaim | null> {
    return this.db.transaction().execute(async (trx) => {
      // Same settings lock order as save/prepare: removal and a new send claim serialize.
      const { rows: config } =
        await sql<SettingsRow>`select recipients,updated_at from weekly_email_settings where id=1 for update`.execute(
          trx,
        );
      await sql`update weekly_email_deliveries set status='cancelled',failure_code='RECIPIENT_REMOVED',updated_at=clock_timestamp() where id=${id}::uuid and status='pending' and not(recipient=any(${config[0].recipients}::text[]))`.execute(
        trx,
      );
      const token = randomUUID();
      const { rows } = await sql<{
        id: string;
        recipient: string;
        attempts: number;
        report_id: string;
      }>`update weekly_email_deliveries set status='sending',attempts=attempts+1,claim_token=${token}::uuid,claimed_at=clock_timestamp(),updated_at=clock_timestamp() where id=${id}::uuid and status='pending' and attempts<3 returning id,recipient,attempts,report_id`.execute(
        trx,
      );
      if (!rows.length) return null;
      const report = await sql<{
        snapshot: ReportSnapshot;
      }>`select snapshot from weekly_email_reports where id=${rows[0].report_id}::uuid`.execute(
        trx,
      );
      return {
        id,
        token,
        recipient: rows[0].recipient,
        attempts: rows[0].attempts,
        snapshot: report.rows[0].snapshot,
      };
    });
  }
  async finish(claim: SendClaim, status: DeliveryStatus, code?: string) {
    await sql`update weekly_email_deliveries set status=${status},failure_code=${code ?? null},sent_at=case when ${status}='sent' then clock_timestamp() else null end,claim_token=null,claimed_at=null,updated_at=clock_timestamp() where id=${claim.id}::uuid and claim_token=${claim.token}::uuid and status='sending'`.execute(
      this.db,
    );
  }
  async recoverAndClean() {
    await sql`update weekly_email_deliveries set status='unknown',failure_code='SEND_CLAIM_EXPIRED',claim_token=null,updated_at=clock_timestamp() where status='sending' and claimed_at<clock_timestamp()-interval '15 minutes'`.execute(
      this.db,
    );
    // Restore retryable work after outages or exhausted infrastructure retries; SMTP attempts remain bounded.
    const { rows: pending } = await sql<{
      id: string;
    }>`select id from weekly_email_deliveries where status='pending' and attempts<3 order by updated_at limit 100`.execute(
      this.db,
    );
    for (const { id } of pending)
      await sql`select graphile_worker.add_job('send_weekly_email',${JSON.stringify({ deliveryId: id })}::json,job_key:=${'weekly-email:' + id},queue_name:='weekly_email_smtp',max_attempts:=3,job_key_mode:='preserve_run_at')`.execute(
        this.db,
      );
    const { rows: old } = await sql<{
      id: string;
    }>`select id from weekly_email_deliveries where status in('sent','failed','unknown','cancelled') and updated_at<clock_timestamp()-interval '30 days' limit 200`.execute(
      this.db,
    );
    for (const { id } of old) {
      await sql`select graphile_worker.remove_job(${'weekly-email:' + id})`.execute(
        this.db,
      );
      await sql`delete from weekly_email_deliveries where id=${id}::uuid and status in('sent','failed','unknown','cancelled')`.execute(
        this.db,
      );
    }
    await sql`delete from weekly_email_reports r where created_at<clock_timestamp()-interval '30 days' and not exists(select 1 from weekly_email_deliveries d where d.report_id=r.id)`.execute(
      this.db,
    );
  }
}
