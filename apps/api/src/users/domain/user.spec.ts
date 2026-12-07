import { describe, expect, it } from 'vitest';
import { can, PERMISSIONS, USER_ROLES } from './user.js';

describe('console permission matrix', () => {
  it('grants superadmin every explicit permission', () => {
    for (const permission of PERMISSIONS)
      expect(can('superadmin', permission)).toBe(true);
  });
  it('allows admin project/key operations but not user or collector management', () => {
    expect(can('admin', 'projects.manage')).toBe(true);
    expect(can('admin', 'keys.manage')).toBe(true);
    expect(can('admin', 'users.manage')).toBe(false);
    expect(can('admin', 'collector.manage')).toBe(false);
  });
  it('allows viewers only telemetry reads and their own account actions', () => {
    expect(can('viewer', 'telemetry.read')).toBe(true);
    expect(can('viewer', 'self')).toBe(true);
    for (const permission of PERMISSIONS.filter((p) => p.endsWith('.manage')))
      expect(can('viewer', permission)).toBe(false);
  });
  it('has exactly three known roles and rejects unclassified operations', () => {
    expect(USER_ROLES).toEqual(['superadmin', 'admin', 'viewer']);
    expect(can('superadmin', undefined)).toBe(false);
  });
});
