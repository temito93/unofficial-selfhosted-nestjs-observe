import type { Selectable } from 'kysely';
import type { ConsoleUsersTable } from '../../database/database.types.js';
import type { ConsoleUser, CredentialUser } from '../domain/user.js';

export const PUBLIC_USER_COLUMNS = [
  'id',
  'email',
  'display_name',
  'role',
  'is_active',
  'must_change_password',
  'created_at',
  'updated_at',
] as const;
export const CREDENTIAL_USER_COLUMNS = [
  ...PUBLIC_USER_COLUMNS,
  'password_hash',
] as const;
export type PublicUserRow = Pick<
  Selectable<ConsoleUsersTable>,
  (typeof PUBLIC_USER_COLUMNS)[number]
>;
export function userFromRow(row: PublicUserRow): ConsoleUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isActive: row.is_active,
    mustChangePassword: row.must_change_password,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export function credentialFromRow(
  row: Selectable<ConsoleUsersTable>,
): CredentialUser {
  return { ...userFromRow(row), passwordHash: row.password_hash };
}
