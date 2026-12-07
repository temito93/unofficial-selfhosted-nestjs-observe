import { api } from '@/lib/api/client';
import type {
  CreateConsoleUserDto,
  UpdateConsoleUserDto,
} from '@/lib/api/generated/api';
import { pagedQueryOptions } from '@/lib/api/pagination';
import { mutationOptions } from '@tanstack/react-query';
export const consoleUsersQueryOptions = () =>
  pagedQueryOptions(['console-users', 'list'], (page, signal) =>
    api.admin.listConsoleUsers(page, { signal }),
  );
export const consoleAuditQueryOptions = () =>
  pagedQueryOptions(['console-users', 'audit'], (page, signal) =>
    api.admin.listConsoleUserAudit(page, { signal }),
  );
export const createConsoleUserMutation = () =>
  mutationOptions({
    gcTime: 0,
    mutationFn: (data: CreateConsoleUserDto) =>
      api.admin.createConsoleUser(data),
  });
export const updateConsoleUserMutation = () =>
  mutationOptions({
    mutationFn: ({ id, ...data }: UpdateConsoleUserDto & { id: string }) =>
      api.admin.updateConsoleUser({ userId: id }, data),
  });
export const resetConsolePasswordMutation = () =>
  mutationOptions({
    gcTime: 0,
    mutationFn: (id: string) =>
      api.admin.resetConsoleUserPassword({ userId: id }),
  });
