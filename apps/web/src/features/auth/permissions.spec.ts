import type { AuthStatusDto, ConsolePermission } from '@/lib/api/generated/api';
import { describe, expect, it, vi } from 'vitest';
import { hasPermission, pagePermission } from './permissions';
const user = {
  id: '1',
  displayName: 'Test',
  email: 'test@example.test',
  isActive: true,
  mustChangePassword: false,
  role: 'viewer',
  createdAt: '',
  updatedAt: '',
} as const;
const session = (permissions: ConsolePermission[]): AuthStatusDto => ({
  enabled: true,
  authenticated: true,
  setupRequired: false,
  user: { ...user },
  permissions,
});
describe('console permission presentation', () => {
  it('hides controls until an authenticated active account is known', () => {
    expect(hasPermission(undefined, 'self')).toBe(false);
    expect(
      hasPermission({ ...session(['self']), authenticated: false }, 'self'),
    ).toBe(false);
    expect(
      hasPermission(
        { ...session(['self']), user: { ...user, isActive: false } },
        'self',
      ),
    ).toBe(false);
  });
  it('uses authoritative permissions and prevents temporary-password bypass', () => {
    expect(
      hasPermission(session(['telemetry.read', 'self']), 'telemetry.read'),
    ).toBe(true);
    expect(
      hasPermission(session(['telemetry.read', 'self']), 'keys.manage'),
    ).toBe(false);
    const forced = {
      ...session(['self', 'users.manage']),
      user: { ...user, mustChangePassword: true },
    };
    expect(hasPermission(forced, 'users.manage')).toBe(false);
    expect(hasPermission(forced, 'self')).toBe(true);
  });
  it('does not expose unsupported user/password management in the public demo', () => {
    vi.stubEnv('VITE_DEMO', 'true');
    try {
      const demo = { ...session([]), enabled: false, user: null };
      expect(hasPermission(demo, 'users.manage')).toBe(false);
      expect(hasPermission(demo, 'self')).toBe(false);
      expect(hasPermission(demo, 'projects.manage')).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('management route permissions', () => {
  it.each([
    ['/admin/users', 'users.manage'],
    ['/settings', 'collector.manage'],
    ['/storage', 'projects.manage'],
    ['/projects/shop/keys', 'keys.manage'],
    ['/projects/shop/settings/storage', 'projects.manage'],
    ['/projects/shop/users', undefined],
    ['/projects/shop/applications', undefined],
  ])('classifies %s', (path, expected) =>
    expect(pagePermission(path)).toBe(expected),
  );
});
