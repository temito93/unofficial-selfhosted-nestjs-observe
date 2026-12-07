import type { UserSession } from '../domain/user-session.js';
export interface AuthSettings {
  sessionDays: number;
}
export abstract class AuthSettingsRepository {
  abstract get(): Promise<AuthSettings>;
  abstract setSessionDays(days: number): Promise<void>;
}
export abstract class SessionsRepository {
  abstract create(
    userId: string,
    expectedPasswordHash: string,
    tokenHash: string,
    maxAgeSeconds: number,
  ): Promise<void>;
  abstract find(tokenHash: string): Promise<UserSession | null>;
  abstract revoke(tokenHash: string): Promise<void>;
  abstract revokeOthers(userId: string, keepTokenHash: string): Promise<void>;
}
