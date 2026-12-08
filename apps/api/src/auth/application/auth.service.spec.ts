import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  RequestBudget,
  type BudgetDecision,
} from '../../rate-limiting/request-budget.js';
import type { Page } from '../../telemetry/common/cursor.js';
import { ConsolePasswordMailer } from '../../users/application/password-mailer.js';
import {
  UsersRepository,
  type CreateUserRecord,
  type UserAuditEvent,
  type UserChanges,
  type UserListQuery,
} from '../../users/application/ports.js';
import { UsersService } from '../../users/application/users.service.js';
import {
  safeUser,
  type ConsoleUser,
  type CredentialUser,
} from '../../users/domain/user.js';
import * as passwords from '../domain/password.js';
import { hashPassword, verifyPassword } from '../domain/password.js';
import { hashSessionToken } from '../domain/session.js';
import type { UserSession } from '../domain/user-session.js';
import { Auth } from './auth.service.js';
import {
  AuthSettingsRepository,
  SessionsRepository,
  type AuthSettings,
} from './ports.js';

const PASS = 'correct long passphrase';
let HASH = '';
beforeAll(async () => {
  HASH = await hashPassword(PASS);
});
class FakeSettings extends AuthSettingsRepository {
  days = 30;
  get(): Promise<AuthSettings> {
    return Promise.resolve({ sessionDays: this.days });
  }
  setSessionDays(days: number): Promise<void> {
    this.days = days;
    return Promise.resolve();
  }
}
class FakeUsers extends UsersRepository {
  rows = new Map<string, CredentialUser>();
  hasUsers() {
    return Promise.resolve(this.rows.size > 0);
  }
  findByEmail(email: string) {
    return Promise.resolve(
      [...this.rows.values()].find((user) => user.email === email) ?? null,
    );
  }
  findById(id: string) {
    return Promise.resolve(this.rows.get(id) ?? null);
  }
  list(_query: UserListQuery): Promise<Page<ConsoleUser>> {
    return Promise.resolve({
      items: [...this.rows.values()].map(safeUser),
      nextCursor: null,
    });
  }
  async create(
    _actor: string,
    input: CreateUserRecord,
    deliver: (user: ConsoleUser) => Promise<void>,
  ): Promise<ConsoleUser> {
    const now = new Date();
    const user: CredentialUser = {
      ...input,
      id: randomUUID(),
      isActive: true,
      mustChangePassword: true,
      createdAt: now,
      updatedAt: now,
    };
    await deliver(safeUser(user));
    this.rows.set(user.id, user);
    return safeUser(user);
  }
  update(_actor: string, id: string, changes: UserChanges) {
    const user = this.rows.get(id)!;
    Object.assign(user, changes);
    return Promise.resolve(safeUser(user));
  }
  async resetPassword(
    _actor: string,
    id: string,
    passwordHash: string,
    deliver: (user: ConsoleUser) => Promise<void>,
  ) {
    const user = this.rows.get(id)!;
    await deliver(safeUser(user));
    user.passwordHash = passwordHash;
    user.mustChangePassword = true;
    return Promise.resolve(safeUser(user));
  }
  changeOwnPassword(
    id: string,
    _session: string,
    expected: string,
    next: string,
  ) {
    const user = this.rows.get(id)!;
    if (user.passwordHash !== expected)
      throw new Error('concurrent password change');
    user.passwordHash = next;
    user.mustChangePassword = false;
    return Promise.resolve();
  }
  auditList(_query: UserListQuery): Promise<Page<UserAuditEvent>> {
    return Promise.resolve({ items: [], nextCursor: null });
  }
}
class FakeSessions extends SessionsRepository {
  rows = new Map<string, UserSession>();
  constructor(
    private readonly users: FakeUsers,
    private readonly settings: FakeSettings,
  ) {
    super();
  }
  create(
    id: string,
    expected: string,
    tokenHash: string,
    maxAgeSeconds: number,
  ): Promise<void> {
    const user = this.users.rows.get(id)!;
    if (!user.isActive || user.passwordHash !== expected)
      throw new UnauthorizedException();
    this.rows.set(tokenHash, {
      tokenHash,
      user: safeUser(user),
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + maxAgeSeconds * 1000),
    });
    return Promise.resolve();
  }
  find(hash: string): Promise<UserSession | null> {
    const session = this.rows.get(hash);
    const user = session ? this.users.rows.get(session.user.id) : null;
    return Promise.resolve(
      session &&
        user?.isActive &&
        session.expiresAt.getTime() > Date.now() &&
        session.createdAt.getTime() + this.settings.days * 86400000 > Date.now()
        ? { ...session, user: safeUser(user) }
        : null,
    );
  }
  revoke(hash: string): Promise<void> {
    this.rows.delete(hash);
    return Promise.resolve();
  }
  revokeOthers(id: string, keep: string): Promise<void> {
    for (const [key, value] of this.rows)
      if (value.user.id === id && key !== keep) this.rows.delete(key);
    return Promise.resolve();
  }
}
class FakeBudget extends RequestBudget {
  counters = new Map<string, number>();
  consume(
    key: string,
    limit: number,
    _window: number,
  ): Promise<BudgetDecision> {
    const count = this.counters.get(key) ?? 0;
    const allowed = count < limit;
    if (allowed) this.counters.set(key, count + 1);
    return Promise.resolve({ allowed, retryAfterSeconds: allowed ? 0 : 900 });
  }
  reset(key: string): Promise<void> {
    this.counters.delete(key);
    return Promise.resolve();
  }
}
function setup() {
  const users = new FakeUsers(),
    settings = new FakeSettings(),
    sessions = new FakeSessions(users, settings),
    budget = new FakeBudget();
  const now = new Date();
  const user: CredentialUser = {
    id: randomUUID(),
    email: 'owner@example.test',
    displayName: 'Owner',
    role: 'superadmin',
    isActive: true,
    mustChangePassword: false,
    passwordHash: HASH,
    createdAt: now,
    updatedAt: now,
  };
  users.rows.set(user.id, user);
  return {
    users,
    settings,
    sessions,
    budget,
    user,
    auth: new Auth(settings, users, sessions, budget),
  };
}

describe('individual console authentication', () => {
  it('fails closed without users and rejects legacy shared-password cookies', async () => {
    const ctx = setup();
    ctx.users.rows.clear();
    expect(await ctx.auth.status(undefined)).toEqual({
      enabled: true,
      authenticated: false,
      setupRequired: true,
      user: null,
      permissions: [],
    });
    expect(await ctx.auth.isAuthenticated('123.signature')).toBe(false);
  });
  it('issues opaque sessions and never exposes a password hash', async () => {
    const { auth, sessions } = setup();
    const issued = await auth.login(
      ' OWNER@example.test ',
      PASS,
      '198.51.100.1',
    );
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sessions.rows.has(issued.token)).toBe(false);
    expect(sessions.rows.has(hashSessionToken(issued.token)!)).toBe(true);
    const status = await auth.status(issued.token);
    expect(status.authenticated).toBe(true);
    expect(status.user?.role).toBe('superadmin');
    expect(status.permissions).toContain('users.manage');
    expect(JSON.stringify(status)).not.toContain(HASH);
  });
  it('returns the same credential error for missing, disabled and wrong-password users', async () => {
    const ctx = setup();
    for (const [email, password] of [
      ['missing@example.test', PASS],
      [ctx.user.email, 'wrong long passphrase'],
    ])
      await expect(
        ctx.auth.login(email, password, '198.51.100.1'),
      ).rejects.toThrow('Invalid email or password');
    ctx.user.isActive = false;
    await expect(
      ctx.auth.login(ctx.user.email, PASS, '198.51.100.1'),
    ).rejects.toThrow('Invalid email or password');
  });
  it('shares login limits between nodes and normalized IP representations', async ({
    onTestFinished,
  }) => {
    // This test checks the shared budget, not scrypt's cost. Ten real KDFs can
    // exceed the test timeout when other monorepo suites compete for CPU in CI.
    // Password verification itself is covered with real hashes in password.spec.ts.
    const verify = vi
      .spyOn(passwords, 'verifyPassword')
      .mockResolvedValue(false);
    onTestFinished(() => verify.mockRestore());
    const ctx = setup();
    const second = new Auth(ctx.settings, ctx.users, ctx.sessions, ctx.budget);
    for (let i = 0; i < 10; i++)
      await expect(
        (i % 2 ? ctx.auth : second).login(
          ctx.user.email,
          'wrong long passphrase',
          '::ffff:198.51.100.1',
        ),
      ).rejects.toThrow(UnauthorizedException);
    expect(verify).toHaveBeenCalledTimes(10);
    expect(verify).toHaveBeenLastCalledWith('wrong long passphrase', HASH);
    await expect(
      second.login(ctx.user.email, PASS, '198.51.100.1'),
    ).rejects.toMatchObject({ status: 429 });
    // The eleventh attempt is rejected before doing another expensive KDF.
    expect(verify).toHaveBeenCalledTimes(10);
    expect([...ctx.budget.counters.keys()].join('')).not.toContain(
      '198.51.100.1',
    );
  });
  it('reads current roles and disable state from shared storage', async () => {
    const ctx = setup();
    const issued = await ctx.auth.login(ctx.user.email, PASS, 'ip');
    const second = new Auth(ctx.settings, ctx.users, ctx.sessions, ctx.budget);
    ctx.user.role = 'viewer';
    expect((await second.status(issued.token)).permissions).not.toContain(
      'users.manage',
    );
    ctx.user.isActive = false;
    expect(await second.isAuthenticated(issued.token)).toBe(false);
  });
  it('revokes only the caller session on logout and only own other sessions on revoke', async () => {
    const ctx = setup();
    const first = await ctx.auth.login(ctx.user.email, PASS, 'ip');
    const second = await ctx.auth.login(ctx.user.email, PASS, 'ip');
    await ctx.auth.signOutEverywhere((await ctx.auth.session(first.token))!);
    expect(await ctx.auth.isAuthenticated(second.token)).toBe(false);
    expect(await ctx.auth.isAuthenticated(first.token)).toBe(true);
    await ctx.auth.logout(first.token);
    expect(await ctx.auth.isAuthenticated(first.token)).toBe(false);
  });
  it('applies expiry and shorter global lifetimes', async () => {
    const ctx = setup();
    const issued = await ctx.auth.login(ctx.user.email, PASS, 'ip');
    ctx.sessions.rows.get(hashSessionToken(issued.token)!)!.createdAt =
      new Date(Date.now() - 10 * 86400000);
    await ctx.auth.setSessionDays(7);
    expect(await ctx.auth.isAuthenticated(issued.token)).toBe(false);
  });
  it('changes a temporary password only after current-password verification', async () => {
    const ctx = setup();
    ctx.user.mustChangePassword = true;
    const issued = await ctx.auth.login(ctx.user.email, PASS, 'ip');
    const session = (await ctx.auth.session(issued.token))!;
    await expect(
      ctx.auth.changePassword(
        session,
        'wrong long password',
        'new long passphrase',
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(ctx.auth.changePassword(session, PASS, PASS)).rejects.toThrow(
      'different',
    );
    await ctx.auth.changePassword(session, PASS, 'new long passphrase');
    expect(
      await verifyPassword('new long passphrase', ctx.user.passwordHash),
    ).toBe(true);
    expect(ctx.user.mustChangePassword).toBe(false);
  });
});

class FakePasswordMail extends ConsolePasswordMailer {
  password = '';
  email = '';
  error: Error | undefined;
  assertReady() {}
  async send(user: ConsoleUser, password: string) {
    if (this.error) throw this.error;
    this.email = user.email;
    this.password = password;
  }
}

describe('console user management service', () => {
  it('creates a normalized account with a one-time temporary password, never a returned hash', async () => {
    const ctx = setup();
    const mail = new FakePasswordMail();
    const created = await new UsersService(ctx.users, mail).create(
      ctx.user.id,
      {
        email: ' NEW@example.test ',
        displayName: ' New User ',
        role: 'viewer',
      },
    );
    expect(created.user.email).toBe('new@example.test');
    expect(created.user.mustChangePassword).toBe(true);
    expect(
      await verifyPassword(
        mail.password,
        ctx.users.rows.get(created.user.id)!.passwordHash,
      ),
    ).toBe(true);
    expect(JSON.stringify(created)).not.toContain('passwordHash');
    expect(JSON.stringify(created)).not.toContain(mail.password);
    expect(mail.email).toBe('new@example.test');
  });
  it('refuses empty updates and administrator self-reset', async () => {
    const ctx = setup();
    const service = new UsersService(ctx.users, new FakePasswordMail());
    await expect(service.update(ctx.user.id, randomUUID(), {})).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.resetPassword(ctx.user.id, ctx.user.id),
    ).rejects.toThrow('Change password');
  });
  it('rejects own role or status changes even when another Superadmin exists', async () => {
    const ctx = setup();
    const service = new UsersService(ctx.users, new FakePasswordMail());
    for (const changes of [
      { role: 'admin' as const },
      { isActive: false },
      { role: 'superadmin' as const },
    ]) {
      await expect(
        service.update(ctx.user.id, ctx.user.id, changes),
      ).rejects.toThrow('own');
    }
  });
  it('rolls back user creation when password email delivery fails', async () => {
    const ctx = setup();
    const mail = new FakePasswordMail();
    mail.error = new Error('SMTP_UNAVAILABLE');
    const size = ctx.users.rows.size;
    await expect(
      new UsersService(ctx.users, mail).create(ctx.user.id, {
        email: 'failure@example.test',
        displayName: 'Failure',
        role: 'viewer',
      }),
    ).rejects.toThrow('SMTP_UNAVAILABLE');
    expect(ctx.users.rows.size).toBe(size);
  });
  it('emails another user a reset credential without returning it', async () => {
    const ctx = setup();
    const mail = new FakePasswordMail();
    const service = new UsersService(ctx.users, mail);
    const created = await service.create(ctx.user.id, {
      email: 'reset@example.test',
      displayName: 'Reset',
      role: 'superadmin',
    });
    const original = mail.password;
    const result = await service.resetPassword(ctx.user.id, created.user.id);
    expect(mail.password).not.toBe(original);
    expect(
      await verifyPassword(
        mail.password,
        ctx.users.rows.get(created.user.id)!.passwordHash,
      ),
    ).toBe(true);
    expect(result.user.mustChangePassword).toBe(true);
    expect(JSON.stringify(result)).not.toContain(mail.password);
  });
});
