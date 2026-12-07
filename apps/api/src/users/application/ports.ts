import type { KeysetCursor, Page } from '../../telemetry/common/cursor.js';
import type { ConsoleUser, CredentialUser, UserRole } from '../domain/user.js';

export interface UserListQuery {
  limit: number;
  cursor: KeysetCursor | null;
}
export interface CreateUserRecord {
  email: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
}
export interface UserChanges {
  role?: UserRole;
  isActive?: boolean;
}
export interface UserAuditEvent {
  id: string;
  actorId: string | null;
  targetUserId: string | null;
  action: string;
  createdAt: Date;
}

export type DeliverTemporaryPassword = (user: ConsoleUser) => Promise<void>;

export abstract class UsersRepository {
  abstract hasUsers(): Promise<boolean>;
  abstract findByEmail(email: string): Promise<CredentialUser | null>;
  abstract findById(id: string): Promise<CredentialUser | null>;
  abstract list(query: UserListQuery): Promise<Page<ConsoleUser>>;
  abstract create(
    actorId: string,
    user: CreateUserRecord,
    deliver: DeliverTemporaryPassword,
  ): Promise<ConsoleUser>;
  abstract update(
    actorId: string,
    userId: string,
    changes: UserChanges,
  ): Promise<ConsoleUser>;
  abstract resetPassword(
    actorId: string,
    userId: string,
    passwordHash: string,
    deliver: DeliverTemporaryPassword,
  ): Promise<ConsoleUser>;
  abstract changeOwnPassword(
    userId: string,
    sessionHash: string,
    expectedHash: string,
    newHash: string,
  ): Promise<void>;
  abstract auditList(query: UserListQuery): Promise<Page<UserAuditEvent>>;
}
