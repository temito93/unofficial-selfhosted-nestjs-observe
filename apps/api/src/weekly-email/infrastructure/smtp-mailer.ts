import { Injectable } from '@nestjs/common';
import type { Transporter } from 'nodemailer';
import { createSmtpTransport } from '../../mail/smtp.js';
import { WeeklyMailer, type SendClaim } from '../application/ports.js';
import { renderWeeklyEmail } from '../domain/render.js';
import { WeeklyEmailConfig } from '../weekly-email.config.js';
@Injectable()
export class SmtpWeeklyMailer extends WeeklyMailer {
  private transport: Transporter | undefined;
  constructor(private readonly config: WeeklyEmailConfig) {
    super();
  }
  async send(claim: SendClaim): Promise<void> {
    const c = this.config.mail;
    if (!this.config.ready()) throw { code: 'ECONNREFUSED', command: 'CONN' };
    this.transport ??= createSmtpTransport(c);
    const result = await this.transport.sendMail({
      from: c.from,
      to: claim.recipient,
      ...renderWeeklyEmail(claim.snapshot, c.dashboardUrl),
      messageId: `<weekly-${claim.id}@${new URL(c.dashboardUrl).hostname}>`,
    });
    if (
      !result.accepted?.some(
        (email: unknown) =>
          typeof email === 'string' &&
          email.toLowerCase() === claim.recipient.toLowerCase(),
      )
    )
      throw { responseCode: 550, command: 'RCPT TO' };
  }
}
