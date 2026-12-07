import type { ConsolePermission } from '@/lib/api/generated/api';
import { useQuery } from '@tanstack/react-query';
import { hasPermission } from './permissions';
import { sessionQueryOptions } from './queries';
export function usePermission(permission: ConsolePermission) {
  const { data } = useQuery(sessionQueryOptions());
  return hasPermission(data, permission);
}
