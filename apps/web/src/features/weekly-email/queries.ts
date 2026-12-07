import { api } from '@/lib/api/client';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
export const weeklyEmailSettingsQueryOptions = () =>
  queryOptions({
    queryKey: ['weekly-email', 'settings'],
    queryFn: ({ signal }) => api.weeklyEmail.getWeeklyEmailSettings({ signal }),
  });
export const updateWeeklyEmailMutation = () =>
  mutationOptions({
    mutationFn: (recipients: string[]) =>
      api.weeklyEmail.updateWeeklyEmailSettings({ recipients }),
  });
export const previewWeeklyEmailMutation = () =>
  mutationOptions({
    mutationFn: () => api.weeklyEmail.getWeeklyEmailPreview(),
    gcTime: 0,
  });
