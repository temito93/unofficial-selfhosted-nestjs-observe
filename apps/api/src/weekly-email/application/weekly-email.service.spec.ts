import { describe, expect, it } from 'vitest';
import { reportingPeriod } from '../domain/period.js';
import type { ReportSnapshot } from '../domain/report.js';
import {
  WeeklyEmailRepository,
  WeeklyMailer,
  WeeklyReportReader,
  type DeliveryStatus,
  type SendClaim,
} from './ports.js';
import { WeeklyEmailService } from './weekly-email.service.js';
const snapshot: ReportSnapshot = {
  period: reportingPeriod(new Date('2026-12-07T10:00:00Z'), 'UTC', '', false)!,
  projects: [],
};
class Store extends WeeklyEmailRepository {
  recipients = ['test@example.test'];
  prepared = false;
  claims = 0;
  attempts = 1;
  finalizationError = false;
  claimed = false;
  finishes: DeliveryStatus[] = [];
  settings() {
    return Promise.resolve({
      recipients: this.recipients,
      updatedAt: new Date(),
    });
  }
  save(recipients: string[]) {
    this.recipients = recipients;
    return this.settings();
  }
  exists() {
    return Promise.resolve(this.prepared);
  }
  prepare() {
    this.prepared = true;
    return Promise.resolve();
  }
  claim(id: string) {
    this.claims++;
    if (this.claimed) return Promise.resolve(null);
    this.claimed = true;
    return Promise.resolve(
      this.recipients.length
        ? {
            id,
            token: 'token',
            recipient: this.recipients[0],
            attempts: this.attempts,
            snapshot,
          }
        : null,
    );
  }
  finish(_claim: SendClaim, status: DeliveryStatus) {
    if (this.finalizationError)
      return Promise.reject(new Error('DB_UNAVAILABLE'));
    this.finishes.push(status);
    if (status === 'pending') this.claimed = false;
    return Promise.resolve();
  }
  recoverAndClean() {
    return Promise.resolve();
  }
}
class Reader extends WeeklyReportReader {
  reads = 0;
  read() {
    this.reads++;
    return Promise.resolve(snapshot);
  }
}
class Mail extends WeeklyMailer {
  error: unknown;
  sent = 0;
  async send() {
    if (this.error) throw this.error;
    this.sent++;
  }
}
function setup() {
  const store = new Store(),
    reader = new Reader(),
    mail = new Mail();
  const config = { timeZone: 'UTC', country: '', ready: () => true };
  return {
    store,
    reader,
    mail,
    service: new WeeklyEmailService(store, reader, mail, config),
  };
}
describe('weekly email service', () => {
  it('does no report work for an empty recipient list or before the local schedule', async () => {
    const c = setup();
    c.store.recipients = [];
    await c.service.tick(new Date('2026-12-07T10:00:00Z'));
    expect(c.reader.reads).toBe(0);
    c.store.recipients = ['a@example.test'];
    await c.service.tick(new Date('2026-12-07T08:00:00Z'));
    expect(c.reader.reads).toBe(0);
  });
  it('skips an already prepared week', async () => {
    const c = setup();
    await c.service.tick(new Date('2026-12-07T10:00:00Z'));
    await c.service.tick(new Date('2026-12-07T11:00:00Z'));
    expect(c.reader.reads).toBe(1);
  });
  it('marks success only after SMTP acceptance', async () => {
    const c = setup();
    await c.service.dispatch('id');
    expect(c.mail.sent).toBe(1);
    expect(c.store.finishes).toEqual(['sent']);
  });
  it('rechecks recipient membership via the claim, skipping removed recipients', async () => {
    const c = setup();
    c.store.recipients = [];
    await c.service.dispatch('id');
    expect(c.mail.sent).toBe(0);
  });
  it('leaves uncertain outcomes blocked and retries confirmed connection failures', async () => {
    const c = setup();
    c.mail.error = { code: 'ETIMEDOUT', command: 'DATA' };
    await c.service.dispatch('id');
    expect(c.store.finishes).toEqual(['unknown']);
    c.store.claimed = false;
    c.mail.error = { code: 'ECONNREFUSED', command: 'CONN' };
    await expect(c.service.dispatch('id')).rejects.toThrow(
      'WEEKLY_EMAIL_RETRYABLE',
    );
    expect(c.store.finishes.at(-1)).toBe('pending');
  });
  it('stops retryable SMTP failures after the third attempt', async () => {
    const c = setup();
    c.store.attempts = 3;
    c.mail.error = { responseCode: 451 };
    await c.service.dispatch('id');
    expect(c.store.finishes).toEqual(['failed']);
  });
  it('does not send again when SMTP accepted but database finalization failed', async () => {
    const c = setup();
    c.store.finalizationError = true;
    await expect(c.service.dispatch('id')).rejects.toThrow('DB_UNAVAILABLE');
    c.store.finalizationError = false;
    await c.service.dispatch('id');
    expect(c.mail.sent).toBe(1);
    expect(c.store.finishes).toEqual([]);
  });
  it('terminates permanent SMTP rejection', async () => {
    const c = setup();
    c.mail.error = { responseCode: 550 };
    await c.service.dispatch('id');
    expect(c.store.finishes).toEqual(['failed']);
  });
});
