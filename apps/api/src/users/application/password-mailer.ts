import type { ConsoleUser } from '../domain/user.js';

/** Never persists or returns the temporary credential; delivery is part of the repository transaction. */
export abstract class ConsolePasswordMailer {
  abstract assertReady(): void;
  abstract send(user: ConsoleUser, temporaryPassword: string): Promise<void>;
}
