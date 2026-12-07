export const USER_ROLES = ['superadmin', 'admin', 'viewer'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const PERMISSIONS = [
  'telemetry.read',
  'projects.manage',
  'keys.manage',
  'collector.manage',
  'users.manage',
  'self',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export function can(
  role: UserRole,
  permission: Permission | undefined,
): boolean {
  if (!permission || !USER_ROLES.includes(role)) return false;
  if (role === 'superadmin') return true;
  if (permission === 'self' || permission === 'telemetry.read') return true;
  return (
    role === 'admin' &&
    (permission === 'projects.manage' || permission === 'keys.manage')
  );
}

export interface ConsoleUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  updatedAt: Date;
}
export interface CredentialUser extends ConsoleUser {
  passwordHash: string;
}
export function safeUser(user: CredentialUser | ConsoleUser): ConsoleUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
