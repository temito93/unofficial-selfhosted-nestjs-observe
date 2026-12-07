import { Module } from '@nestjs/common';
import { ConsolePasswordMailer } from './application/password-mailer.js';
import { UsersRepository } from './application/ports.js';
import { UsersService } from './application/users.service.js';
import { ConsoleUsersController } from './http/users.controller.js';
import { PostgresUsersRepository } from './infrastructure/postgres-users.repository.js';
import { SmtpConsolePasswordMailer } from './infrastructure/smtp-password-mailer.js';
@Module({
  controllers: [ConsoleUsersController],
  providers: [
    UsersService,
    { provide: ConsolePasswordMailer, useClass: SmtpConsolePasswordMailer },
    { provide: UsersRepository, useClass: PostgresUsersRepository },
  ],
  exports: [UsersRepository],
})
export class UsersModule {}
