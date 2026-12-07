import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Transporter } from 'nodemailer';
import type { Env } from '../../config/env.js';
import {
  createSmtpTransport,
  dashboardUrl,
  mailReadiness,
  readMailConfig,
  type MailConfig,
} from '../../mail/smtp.js';
import { ConsolePasswordMailer } from '../application/password-mailer.js';
import type { ConsoleUser } from '../domain/user.js';

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ]!,
  );
export function passwordEmail(password: string, url: string) {
  const link = dashboardUrl(url);
  return {
    subject: 'Observe — your temporary password',
    text: `Your console account was created or its password was reset by a Superadmin.\n\nTemporary password: ${password}\n\nSign in: ${link}\nYou must choose a new password before accessing the dashboard. If you did not expect this email, contact your administrator.`,
    html: `<html lang="en"><body style="font:16px/1.6 Arial,sans-serif;color:#222"><h1 style="font-size:24px">Temporary password</h1><p>Your console account was created or its password was reset by a Superadmin.</p><p>Use this temporary password to sign in:</p><p><strong style="font:20px monospace">${escape(password)}</strong></p><p><a href="${escape(link)}">Open the dashboard</a></p><p>You must choose a new password before accessing the dashboard.</p><p>If you did not expect this email, contact your administrator.</p></body></html>`,
  };
}
@Injectable()
export class SmtpConsolePasswordMailer extends ConsolePasswordMailer {
  private readonly config: MailConfig;
  private readonly logger = new Logger(SmtpConsolePasswordMailer.name);
  private transport: Transporter | undefined;
  constructor(config: ConfigService<Env, true>) {
    super();
    this.config = readMailConfig((key) => config.get(key, { infer: true }));
  }
  assertReady() {
    if (mailReadiness(this.config) !== 'ready')
      throw new ServiceUnavailableException({
        code: 'PASSWORD_EMAIL_UNAVAILABLE',
        message:
          'Password email is not configured. Check the SMTP settings, sender and dashboard URL.',
      });
  }
  async send(user: ConsoleUser, temporaryPassword: string) {
    this.assertReady();
    try {
      // Security mutations wait for SMTP acceptance. Use bounded timeouts and never auto-retry a password reset.
      this.transport ??= createSmtpTransport(this.config, 10000);
      const messageId = `<password-${randomUUID()}@${new URL(this.config.dashboardUrl).hostname}>`;
      const result = await this.transport.sendMail({
        from: this.config.from,
        to: user.email,
        messageId,
        ...passwordEmail(temporaryPassword, this.config.dashboardUrl),
      });
      if (
        !result.accepted?.some(
          (address: unknown) =>
            typeof address === 'string' &&
            address.toLowerCase() === user.email.toLowerCase(),
        )
      )
        throw new Error('SMTP_RECIPIENT_NOT_ACCEPTED');
      this.logger.log({
        event: 'console_password_email_accepted',
        userId: user.id,
      });
    } catch {
      // SMTP errors can contain addresses or authentication details. Do not log raw provider errors.
      this.logger.warn({
        event: 'console_password_email_failed',
        userId: user.id,
      });
      throw new ServiceUnavailableException({
        code: 'PASSWORD_EMAIL_UNAVAILABLE',
        message:
          'The password email could not be confirmed. No account change was saved. Please try again.',
      });
    }
  }
}
