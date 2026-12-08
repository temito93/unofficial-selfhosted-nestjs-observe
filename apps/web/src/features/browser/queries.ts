import { api } from '@/lib/api/client';
import type {
  CreateBrowserAppDto,
  UpdateBrowserAppDto,
} from '@/lib/api/generated/api';
import { mutationOptions, queryOptions } from '@tanstack/react-query';

/** Hours back from now the browser pages cover. */
export const BROWSER_WINDOWS = [
  { value: 1, label: '1h' },
  { value: 24, label: '24h' },
  { value: 168, label: '7d' },
  { value: 720, label: '30d' },
] as const;
export const DEFAULT_BROWSER_HOURS = 24;

export const browserAppsQueryOptions = (project: string) =>
  queryOptions({
    queryKey: ['browser-apps', 'list', project],
    queryFn: ({ signal }) =>
      api.projects.listBrowserApps({ project }, { signal }),
  });

export const browserAppQueryOptions = (project: string, appId: string) =>
  queryOptions({
    queryKey: ['browser-apps', 'one', project, appId],
    queryFn: ({ signal }) =>
      api.projects.getBrowserApp({ project, appId }, { signal }),
  });

export const browserOverviewQueryOptions = (
  project: string,
  appId: string,
  hours: number,
) =>
  queryOptions({
    queryKey: ['browser-apps', 'overview', project, appId, hours],
    queryFn: ({ signal }) =>
      api.projects.getBrowserOverview({ project, appId, hours }, { signal }),
  });

export const browserRoutesQueryOptions = (
  project: string,
  appId: string,
  hours: number,
) =>
  queryOptions({
    queryKey: ['browser-apps', 'routes', project, appId, hours],
    queryFn: ({ signal }) =>
      api.projects.listBrowserRoutes({ project, appId, hours }, { signal }),
  });

export const browserErrorsQueryOptions = (
  project: string,
  appId: string,
  hours: number,
) =>
  queryOptions({
    queryKey: ['browser-apps', 'errors', project, appId, hours],
    queryFn: ({ signal }) =>
      api.projects.listBrowserErrorGroups(
        { project, appId, hours },
        { signal },
      ),
  });

export const browserRequestsQueryOptions = (
  project: string,
  appId: string,
  hours: number,
  failed: boolean,
) =>
  queryOptions({
    queryKey: ['browser-apps', 'requests', project, appId, hours, failed],
    queryFn: ({ signal }) =>
      api.projects.listBrowserRequests(
        { project, appId, hours, ...(failed ? { failed: true } : {}) },
        { signal },
      ),
  });

export const createBrowserAppMutation = (project: string) =>
  mutationOptions({
    mutationFn: (body: CreateBrowserAppDto) =>
      api.projects.createBrowserApp({ project }, body),
  });

export const updateBrowserAppMutation = (project: string) =>
  mutationOptions({
    mutationFn: ({ appId, ...body }: UpdateBrowserAppDto & { appId: string }) =>
      api.projects.updateBrowserApp({ project, appId }, body),
  });

export const rotateBrowserKeyMutation = (project: string) =>
  mutationOptions({
    mutationFn: (appId: string) =>
      api.projects.rotateBrowserAppKey({ project, appId }),
  });

export const deleteBrowserAppMutation = (project: string) =>
  mutationOptions({
    mutationFn: (appId: string) =>
      api.projects.deleteBrowserApp({ project, appId }),
  });
