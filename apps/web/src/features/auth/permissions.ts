import type { AuthStatusDto, ConsolePermission } from '@/lib/api/generated/api';

export function hasPermission(
  session: AuthStatusDto | undefined,
  permission: ConsolePermission,
): boolean {
  if (!session) return false;
  if (import.meta.env.VITE_DEMO === 'true' && !session.enabled)
    return permission !== 'users.manage' && permission !== 'self';
  return (
    session.authenticated &&
    !!session.user?.isActive &&
    (!session.user.mustChangePassword || permission === 'self') &&
    session.permissions.includes(permission)
  );
}

/** Management pages must also react when a role changes while they are open. */
export function pagePermission(
  pathname: string,
): ConsolePermission | undefined {
  if (pathname === '/admin/users' || pathname.startsWith('/admin/users/'))
    return 'users.manage';
  if (pathname === '/settings') return 'collector.manage';
  if (pathname === '/storage') return 'projects.manage';
  if (/^\/projects\/[^/]+\/keys(?:\/|$)/.test(pathname)) return 'keys.manage';
  if (/^\/projects\/[^/]+\/settings(?:\/|$)/.test(pathname))
    return 'projects.manage';
  return undefined;
}
