import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../../auth/domain/password.js';
import type { UserRole } from '../domain/user.js';
import { ConsolePasswordMailer } from './password-mailer.js';
import { UsersRepository, type UserChanges } from './ports.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly mailer: ConsolePasswordMailer,
  ) {}
  async create(
    actorId: string,
    input: { email: string; displayName: string; role: UserRole },
  ) {
    this.mailer.assertReady();
    const temporaryPassword = randomBytes(24).toString('base64url');
    const user = await this.users.create(
      actorId,
      {
        email: input.email.trim().toLowerCase(),
        displayName: input.displayName.trim(),
        role: input.role,
        passwordHash: await hashPassword(temporaryPassword),
      },
      (user) => this.mailer.send(user, temporaryPassword),
    );
    return { user, message: 'Temporary password sent to the user’s email' };
  }
  async update(actorId: string, id: string, changes: UserChanges) {
    if (actorId === id)
      throw new ForbiddenException(
        'You cannot change your own role or active status',
      );
    if (changes.role === undefined && changes.isActive === undefined)
      throw new BadRequestException('Choose a role or status change');
    return this.users.update(actorId, id, changes);
  }
  async resetPassword(actorId: string, id: string) {
    if (actorId === id)
      throw new BadRequestException('Use Change password for your own account');
    this.mailer.assertReady();
    const temporaryPassword = randomBytes(24).toString('base64url');
    const user = await this.users.resetPassword(
      actorId,
      id,
      await hashPassword(temporaryPassword),
      (user) => this.mailer.send(user, temporaryPassword),
    );
    return { user, message: 'Temporary password sent to the user’s email' };
  }
}
