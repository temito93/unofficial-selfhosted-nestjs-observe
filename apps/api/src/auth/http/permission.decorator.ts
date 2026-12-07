import {
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Permission } from '../../users/domain/user.js';
import type { UserSession } from '../domain/user-session.js';

export const REQUIRED_PERMISSION = Symbol('required_permission');
export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION, permission);
export type ConsoleRequest = Request & { consoleSession?: UserSession };
export const CurrentConsoleSession = createParamDecorator(
  (_: unknown, context: ExecutionContext): UserSession => {
    const session = context
      .switchToHttp()
      .getRequest<ConsoleRequest>().consoleSession;
    if (!session) throw new UnauthorizedException('Sign in to continue');
    return session;
  },
);
