import type { ConsoleUser } from '../../users/domain/user.js';
export interface UserSession {
  tokenHash: string;
  user: ConsoleUser;
  createdAt: Date;
  expiresAt: Date;
}
