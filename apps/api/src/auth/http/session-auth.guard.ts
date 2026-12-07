import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { can, type Permission } from '../../users/domain/user.js';
import { Auth } from '../application/auth.service.js';
import {
  REQUIRED_PERMISSION,
  type ConsoleRequest,
} from './permission.decorator.js';
import { IS_PUBLIC } from './public.decorator.js';
import { sessionToken } from './session-cookie.js';

/** Explicit permissions, current database role and no shared-password/no-user bypass. */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly auth: Auth,
    private readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const request = context.switchToHttp().getRequest<ConsoleRequest>();
    const session = await this.auth.session(sessionToken(request));
    if (!session)
      throw new UnauthorizedException('Sign in to use the dashboard');
    request.consoleSession = session;
    const permission = this.reflector.getAllAndOverride<Permission>(
      REQUIRED_PERMISSION,
      [context.getHandler(), context.getClass()],
    );
    if (session.user.mustChangePassword && permission !== 'self')
      throw new ForbiddenException({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Change your temporary password before continuing',
      });
    if (
      permission === 'telemetry.read' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    )
      throw new ForbiddenException(
        'A write permission must be explicitly assigned',
      );
    if (!can(session.user.role, permission))
      throw new ForbiddenException(
        'You do not have permission for this action',
      );
    return true;
  }
}
