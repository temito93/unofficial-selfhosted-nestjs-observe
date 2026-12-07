import { isEmail } from 'class-validator';
import nodemailer from 'nodemailer';
import type { Env } from '../config/env.js';
export interface MailConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  from: string;
  dashboardUrl: string;
}
export function dashboardUrl(value: string): string {
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error('Invalid dashboard URL');
  return url.toString();
}
export function mailReadiness(
  c: MailConfig,
): 'ready' | 'not_configured' | 'invalid' {
  if (!c.host && !c.from && !c.username && !c.password) return 'not_configured';
  try {
    dashboardUrl(c.dashboardUrl);
  } catch {
    return 'invalid';
  }
  const address = c.from.match(/<([^<>]+)>$/)?.[1] ?? c.from;
  return c.host.trim() &&
    isEmail(address) &&
    Number.isInteger(c.port) &&
    c.port > 0 &&
    c.port < 65536 &&
    !!c.username === !!c.password
    ? 'ready'
    : 'invalid';
}

export function readMailConfig(
  get: <K extends keyof Env>(key: K) => Env[K],
): MailConfig {
  return {
    host: get('MAILER_SMTP_HOST').trim(),
    port: Number(get('MAILER_SMTP_PORT')),
    username: get('MAILER_SMTP_USERNAME').trim(),
    password: get('MAILER_SMTP_PASSWORD'),
    from: get('MAILER_FROM').trim(),
    dashboardUrl: get('OBSERVE_DASHBOARD_URL').trim(),
  };
}
export function createSmtpTransport(c: MailConfig, socketTimeout = 60000) {
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.port === 465,
    auth:
      c.username && c.password
        ? { user: c.username, pass: c.password }
        : undefined,
    connectionTimeout: Math.min(30000, socketTimeout),
    greetingTimeout: Math.min(30000, socketTimeout),
    socketTimeout,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });
}
