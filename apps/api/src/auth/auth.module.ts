import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RateLimitingModule } from '../rate-limiting/rate-limiting.module.js';
import { UsersModule } from '../users/users.module.js';
import { Auth } from './application/auth.service.js';
import {
  AuthSettingsRepository,
  SessionsRepository,
} from './application/ports.js';
import { AuthController } from './http/auth.controller.js';
import { SessionAuthGuard } from './http/session-auth.guard.js';
import { PostgresAuthSettingsRepository } from './infrastructure/postgres-auth-settings.repository.js';
import { PostgresSessionsRepository } from './infrastructure/postgres-sessions.repository.js';

@Module({
  imports: [RateLimitingModule, UsersModule],
  controllers: [AuthController],
  providers: [
    Auth,
    {
      provide: AuthSettingsRepository,
      useClass: PostgresAuthSettingsRepository,
    },
    { provide: SessionsRepository, useClass: PostgresSessionsRepository },
    { provide: APP_GUARD, useClass: SessionAuthGuard },
  ],
})
export class AuthModule {}
