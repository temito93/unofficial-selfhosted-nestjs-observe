import { api } from '@/lib/api/client';
import type { ChangePasswordDto, LoginDto } from '@/lib/api/generated/api';
import { mutationOptions, queryOptions } from '@tanstack/react-query';

/** Current internal console user, permissions and bootstrap state. */
export const sessionQueryOptions = () =>
  queryOptions({
    queryKey: ['auth', 'session'],
    queryFn: ({ signal }) => api.auth.getSession({ signal }),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

/** Session lifetime, set in Collector settings. */
export const authSettingsQueryOptions = () =>
  queryOptions({
    queryKey: ['auth', 'settings'],
    queryFn: ({ signal }) => api.auth.getAuthSettings({ signal }),
  });

export const loginMutation = () =>
  mutationOptions({
    mutationFn: (credentials: LoginDto) => api.auth.login(credentials),
  });

export const logoutMutation = () =>
  mutationOptions({
    mutationFn: () => api.auth.logout(),
  });

export const updateAuthSettingsMutation = () =>
  mutationOptions({
    mutationFn: (sessionDays: number) =>
      api.auth.updateAuthSettings({ sessionDays }),
  });

export const signOutEverywhereMutation = () =>
  mutationOptions({
    mutationFn: () => api.auth.signOutEverywhere(),
  });

export const changePasswordMutation = () =>
  mutationOptions({
    gcTime: 0,
    mutationFn: (data: ChangePasswordDto) => api.auth.changeOwnPassword(data),
  });
