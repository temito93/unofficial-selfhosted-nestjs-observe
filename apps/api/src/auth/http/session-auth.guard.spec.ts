import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { Permission, UserRole } from '../../users/domain/user.js';
import type { Auth } from '../application/auth.service.js';
import type { UserSession } from '../domain/user-session.js';
import { REQUIRED_PERMISSION } from './permission.decorator.js';
import { IS_PUBLIC } from './public.decorator.js';
import { SessionAuthGuard } from './session-auth.guard.js';

function setup(
  role: UserRole = 'viewer',
  permission?: Permission,
  method = 'GET',
  mustChange = false,
) {
  const handler = () => {};
  const controller = class {};
  if (permission)
    Reflect.defineMetadata(REQUIRED_PERMISSION, permission, handler);
  const request = { headers: { cookie: 'observe_session=test' }, method };
  const session = {
    user: { id: 'u', role, mustChangePassword: mustChange },
  } as unknown as UserSession;
  const auth = { session: vi.fn().mockResolvedValue(session) };
  const context = {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return {
    handler,
    auth,
    context,
    guard: new SessionAuthGuard(auth as unknown as Auth, new Reflector()),
  };
}

describe('console session permission guard', () => {
  it('rejects anonymous and unclassified access', async () => {
    const missing = setup();
    missing.auth.session.mockResolvedValue(null);
    await expect(missing.guard.canActivate(missing.context)).rejects.toThrow(
      UnauthorizedException,
    );
    const unknown = setup('superadmin');
    await expect(unknown.guard.canActivate(unknown.context)).rejects.toThrow(
      ForbiddenException,
    );
  });
  it('allows viewer reads but denies management and implicit read-permission writes', async () => {
    const read = setup('viewer', 'telemetry.read');
    await expect(read.guard.canActivate(read.context)).resolves.toBe(true);
    const write = setup('viewer', 'projects.manage', 'POST');
    await expect(write.guard.canActivate(write.context)).rejects.toThrow(
      ForbiddenException,
    );
    const missingWritePermission = setup(
      'superadmin',
      'telemetry.read',
      'POST',
    );
    await expect(
      missingWritePermission.guard.canActivate(missingWritePermission.context),
    ).rejects.toThrow(ForbiddenException);
  });
  it.each(['superadmin', 'admin', 'viewer'] as const)(
    'blocks every dashboard action for temporary-password %s sessions',
    async (role) => {
      for (const permission of [
        'users.manage',
        'collector.manage',
        'projects.manage',
        'telemetry.read',
      ] as const) {
        for (const method of ['GET', 'POST']) {
          const blocked = setup(role, permission, method, true);
          await expect(
            blocked.guard.canActivate(blocked.context),
          ).rejects.toMatchObject({
            response: { code: 'PASSWORD_CHANGE_REQUIRED' },
          });
        }
      }
      const own = setup(role, 'self', 'POST', true);
      await expect(own.guard.canActivate(own.context)).resolves.toBe(true);
    },
  );
  it('keeps explicit public/API-key routes independent from a user session', async () => {
    const ctx = setup();
    Reflect.defineMetadata(IS_PUBLIC, true, ctx.handler);
    await expect(ctx.guard.canActivate(ctx.context)).resolves.toBe(true);
    expect(ctx.auth.session).not.toHaveBeenCalled();
  });
});
