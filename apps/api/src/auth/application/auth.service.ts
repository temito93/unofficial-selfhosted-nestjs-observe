import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { loginBudgetKey } from '../../rate-limiting/login-budget-key.js';
import { RateLimitException } from '../../rate-limiting/rate-limit-exception.js';
import { RequestBudget } from '../../rate-limiting/request-budget.js';
import { UsersRepository } from '../../users/application/ports.js';
import {
  can,
  PERMISSIONS,
  safeUser,
  type ConsoleUser,
  type Permission,
} from '../../users/domain/user.js';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from '../domain/password.js';
import {
  hashSessionToken,
  newSessionToken,
  sessionMaxAgeSeconds,
} from '../domain/session.js';
import type { UserSession } from '../domain/user-session.js';
import { AuthSettingsRepository, SessionsRepository } from './ports.js';

export interface IssuedSession {
  token: string;
  maxAgeSeconds: number;
}
export interface AuthStatus {
  enabled: boolean;
  authenticated: boolean;
  setupRequired: boolean;
  user: ConsoleUser | null;
  permissions: Permission[];
}

@Injectable()
export class Auth {
  constructor(
    private readonly settingsRepository: AuthSettingsRepository,
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly budget: RequestBudget,
  ) {}
  async session(token: string | undefined): Promise<UserSession | null> {
    const hash = hashSessionToken(token);
    return hash ? this.sessions.find(hash) : null;
  }
  async isAuthenticated(token: string | undefined): Promise<boolean> {
    return (await this.session(token)) !== null;
  }
  async status(token: string | undefined): Promise<AuthStatus> {
    const session = await this.session(token);
    return {
      enabled: true,
      authenticated: session !== null,
      setupRequired: !session && !(await this.users.hasUsers()),
      user: session ? safeUser(session.user) : null,
      permissions: session
        ? PERMISSIONS.filter(
            (permission) =>
              (!session.user.mustChangePassword || permission === 'self') &&
              can(session.user.role, permission),
          )
        : [],
    };
  }
  async login(
    email: string,
    password: string,
    client: string,
  ): Promise<IssuedSession> {
    const key = loginBudgetKey(client);
    const decision = await this.budget.consume(key, 10, 15 * 60);
    if (!decision.allowed)
      throw new RateLimitException(
        decision.retryAfterSeconds,
        'Too many failed sign-ins. Try again later.',
      );
    const user = await this.users.findByEmail(email.trim().toLowerCase());
    const valid = await verifyPassword(
      password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!valid || !user?.isActive)
      throw new UnauthorizedException('Invalid email or password');
    const { sessionDays } = await this.settingsRepository.get();
    const maxAgeSeconds = sessionMaxAgeSeconds(sessionDays);
    const token = newSessionToken();
    await this.sessions.create(
      user.id,
      user.passwordHash,
      hashSessionToken(token)!,
      maxAgeSeconds,
    );
    await this.budget.reset(key);
    return { token, maxAgeSeconds };
  }
  async logout(token: string | undefined): Promise<void> {
    const hash = hashSessionToken(token);
    if (hash) await this.sessions.revoke(hash);
  }
  async settings(): Promise<{ enabled: boolean; sessionDays: number }> {
    return { enabled: true, ...(await this.settingsRepository.get()) };
  }
  async setSessionDays(
    days: number,
  ): Promise<{ enabled: boolean; sessionDays: number }> {
    await this.settingsRepository.setSessionDays(days);
    return this.settings();
  }
  async signOutEverywhere(session: UserSession): Promise<void> {
    await this.sessions.revokeOthers(session.user.id, session.tokenHash);
  }
  async changePassword(
    session: UserSession,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.users.findById(session.user.id);
    if (!user?.isActive) throw new UnauthorizedException('Sign in again');
    if (!(await verifyPassword(currentPassword, user.passwordHash)))
      throw new BadRequestException('Current password is incorrect');
    if (newPassword === currentPassword)
      throw new BadRequestException('Choose a different new password');
    await this.users.changeOwnPassword(
      user.id,
      session.tokenHash,
      user.passwordHash,
      await hashPassword(newPassword),
    );
  }
}
