import { AppShell } from '@/components/layout/app-shell';
import { NotFound } from '@/components/not-found';
import { RouteError } from '@/components/route-error';
import { PageSkeleton } from '@/components/states';
import { apiKeysQueryOptions } from '@/features/api-keys/queries';
import { applicationsQueryOptions } from '@/features/applications/queries';
import { loginHref, safeNext } from '@/features/auth/login-path';
import { hasPermission } from '@/features/auth/permissions';
import {
  authSettingsQueryOptions,
  sessionQueryOptions,
} from '@/features/auth/queries';
import {
  browserAppQueryOptions,
  browserAppsQueryOptions,
} from '@/features/browser/queries';
import {
  consoleAuditQueryOptions,
  consoleUsersQueryOptions,
} from '@/features/console-users/queries';
import {
  errorGroupQueryOptions,
  errorGroupsQueryOptions,
} from '@/features/errors/queries';
import { errorListSearch } from '@/features/errors/search';
import {
  jobDetailQueryOptions,
  jobListQueryOptions,
  jobStatsQueryOptions,
} from '@/features/jobs/queries';
import { jobGroupSearch } from '@/features/jobs/search';
import { logsQueryOptions } from '@/features/logs/queries';
import { logsSearch } from '@/features/logs/search';
import { mapQueryOptions } from '@/features/map/queries';
import {
  overviewQueryOptions,
  previousOverviewQueryOptions,
} from '@/features/overview/queries';
import {
  runtimeInstancesQueryOptions,
  runtimeMetricsQueryOptions,
} from '@/features/profiler/queries';
import { profilerSearch } from '@/features/profiler/search';
import {
  projectQueryOptions,
  projectsQueryOptions,
} from '@/features/projects/queries';
import { releasesQueryOptions } from '@/features/releases/queries';
import {
  operationsQueryOptions,
  requestDetailQueryOptions,
  requestListQueryOptions,
} from '@/features/requests/queries';
import { operationSearch } from '@/features/requests/search';
import { selfObserveQueryOptions } from '@/features/self-observe/queries';
import { servicesQueryOptions } from '@/features/services/queries';
import {
  previousSpanQueryOptions,
  previousSpansQueryOptions,
  spanInvocationsQueryOptions,
  spanQueryOptions,
  spanSamplesQueryOptions,
  spansQueryOptions,
} from '@/features/spans/queries';
import { spanSearch, spansSearch } from '@/features/spans/search';
import { spanKeyOf } from '@/features/spans/span-key';
import {
  projectStorageQueryOptions,
  storageOverviewQueryOptions,
  storageTrimsQueryOptions,
} from '@/features/storage/queries';
import { projectStorageSearch } from '@/features/storage/search';
import { traceQueryOptions } from '@/features/traces/queries';
import { userQueryOptions, usersQueryOptions } from '@/features/users/queries';
import { userSearch, usersSearch } from '@/features/users/search';
import { weeklyEmailSettingsQueryOptions } from '@/features/weekly-email/queries';
import { errorStatus } from '@/lib/api/client';
import type { ConsolePermission } from '@/lib/api/generated/api';
import { pickWindow, scopeFromParams, windowFromParams } from '@/lib/api/scope';
import { paths } from '@/lib/paths';
import { parseRequestSearch } from '@/lib/search';
import { readStoredWindow, withStoredWindow } from '@/lib/stored-window';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import {
  createBrowserRouter,
  redirect,
  type LoaderFunctionArgs,
  type MiddlewareFunction,
} from 'react-router';

/**
 * A 401 means the session ended (expired, signed out elsewhere, password changed): mark it
 * signed out and go to the sign-in page, coming back here afterwards.
 */
function onUnauthorized(error: unknown) {
  if (errorStatus(error) === 403) {
    void queryClient
      .fetchQuery(sessionQueryOptions())
      .then((session) => {
        if (session.user?.mustChangePassword)
          void router.navigate(paths.changePassword, { replace: true });
      })
      .catch(() => {});
    return;
  }
  if (errorStatus(error) !== 401) return;
  const location = router.state.navigation.location ?? router.state.location;
  if (location.pathname === paths.login) return;
  void queryClient.cancelQueries({
    predicate: (q) => q.queryKey[0] !== 'auth',
  });
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
  void router.navigate(loginHref(location.pathname + location.search), {
    replace: true,
  });
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onUnauthorized }),
  mutationCache: new MutationCache({ onError: onUnauthorized }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Client errors (bad filter, not found) won't fix themselves on retry.
      retry: (failureCount, error) => {
        const status = errorStatus(error) ?? 0;
        return !(status >= 400 && status < 500) && failureCount < 2;
      },
    },
  },
});

function param(params: LoaderFunctionArgs['params'], name: string): string {
  const value = params[name];
  if (!value) throw new Response('Not found', { status: 404 });
  return value;
}

/** The project (from the path) + application and time window (from the search params). */
const scopeOf = ({ request, params }: LoaderFunctionArgs) =>
  scopeFromParams(
    param(params, 'projectId'),
    new URL(request.url).searchParams,
  );

/** Vite's `base` (e.g. the demo on GitHub Pages under /<repo>/), without the trailing slash. */
const BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '');

/** The app path of a request URL, without the basename. */
const appPath = (url: URL) =>
  url.pathname.startsWith(BASENAME)
    ? url.pathname.slice(BASENAME.length) || '/'
    : url.pathname;

/**
 * The app needs an authenticated internal user first. A middleware, so
 * it runs before any loader fires a request that would only get a 401.
 */
const requireSession: MiddlewareFunction = async ({ request }) => {
  const session = await queryClient.fetchQuery(sessionQueryOptions());
  if (session.enabled && !session.authenticated) {
    const url = new URL(request.url);
    throw redirect(loginHref(appPath(url) + url.search));
  }
  if (
    session.user?.mustChangePassword &&
    appPath(new URL(request.url)) !== paths.changePassword
  )
    throw redirect(paths.changePassword);
};

const requirePermission =
  (permission: ConsolePermission): MiddlewareFunction =>
  async () => {
    const session = await queryClient.ensureQueryData(sessionQueryOptions());
    if (!hasPermission(session, permission))
      throw new Response('You do not have permission to open this page.', {
        status: 403,
      });
  };

/** The sign-in page only makes sense while signed out. */
async function redirectIfSignedIn({ request }: LoaderFunctionArgs) {
  const session = await queryClient.fetchQuery(sessionQueryOptions());
  if (!session.enabled || session.authenticated) {
    return redirect(
      session.user?.mustChangePassword
        ? paths.changePassword
        : safeNext(new URL(request.url).searchParams.get('next')),
    );
  }
  return null;
}

/** A URL without a time window opens on the one picked last time (localStorage). */
function restoreTimeWindow({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const search = withStoredWindow(url.searchParams, readStoredWindow());
  if (!search) return null;
  return redirect(`${appPath(url)}?${search}`);
}

const projectOf = ({ params }: LoaderFunctionArgs) =>
  param(params, 'projectId');

/*
 * Loaders only warm the TanStack Query cache (they return nothing). Components
 * read the same queryOptions with useSuspenseQuery, so the cache stays the
 * single source of truth. Page components are lazy-loaded per route.
 */
export const router = createBrowserRouter(
  [
    {
      path: '/login',
      loader: redirectIfSignedIn,
      HydrateFallback: PageSkeleton,
      ErrorBoundary: RouteError,
      lazy: async () => ({
        Component: (await import('@/features/auth/login-page')).LoginPage,
      }),
    },
    {
      path: '/change-password',
      loader: () =>
        import.meta.env.VITE_DEMO === 'true' ? redirect(paths.projects) : null,
      middleware: [requireSession],
      HydrateFallback: PageSkeleton,
      ErrorBoundary: RouteError,
      lazy: async () => ({
        Component: (await import('@/features/auth/change-password-page'))
          .ChangePasswordPage,
      }),
    },
    {
      path: '/',
      Component: AppShell,
      middleware: [requireSession],
      HydrateFallback: PageSkeleton,
      ErrorBoundary: RouteError,
      children: [
        {
          // Pathless layout: page errors render inside the shell.
          ErrorBoundary: RouteError,
          loader: restoreTimeWindow,
          children: [
            { index: true, loader: () => redirect(paths.projects) },
            {
              path: 'projects',
              loader: async ({ request }) => {
                await queryClient.ensureQueryData(
                  projectsQueryOptions(
                    windowFromParams(new URL(request.url).searchParams),
                  ),
                );
              },
              lazy: async () => ({
                Component: (await import('@/features/projects/projects-page'))
                  .ProjectsPage,
              }),
            },
            {
              path: 'admin/users',
              middleware: [requirePermission('users.manage')],
              loader: async () => {
                await Promise.all([
                  queryClient.ensureInfiniteQueryData(
                    consoleUsersQueryOptions(),
                  ),
                  queryClient.ensureInfiniteQueryData(
                    consoleAuditQueryOptions(),
                  ),
                ]);
              },
              lazy: async () => ({
                Component: (
                  await import('@/features/console-users/console-users-page')
                ).ConsoleUsersPage,
              }),
            },
            {
              path: 'storage',
              middleware: [requirePermission('projects.manage')],
              loader: async () => {
                await queryClient.ensureQueryData(
                  storageOverviewQueryOptions(),
                );
              },
              lazy: async () => ({
                Component: (await import('@/features/storage/storage-page'))
                  .StoragePage,
              }),
            },
            {
              path: 'settings',
              middleware: [requirePermission('collector.manage')],
              loader: async () => {
                await Promise.all([
                  queryClient.ensureQueryData(selfObserveQueryOptions()),
                  queryClient.ensureQueryData(authSettingsQueryOptions()),
                  import.meta.env.VITE_DEMO === 'true'
                    ? Promise.resolve()
                    : queryClient.ensureQueryData(
                        weeklyEmailSettingsQueryOptions(),
                      ),
                ]);
              },
              lazy: async () => ({
                Component: (
                  await import('@/features/settings/instance-settings-page')
                ).InstanceSettingsPage,
              }),
            },
            {
              path: 'projects/:projectId',
              // A missing project 404s here, before any child loader runs.
              loader: async (args) => {
                await queryClient.ensureQueryData(
                  projectQueryOptions(projectOf(args)),
                );
              },
              children: [
                {
                  index: true,
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    await Promise.all([
                      queryClient.ensureQueryData(overviewQueryOptions(scope)),
                      queryClient.ensureQueryData(
                        operationsQueryOptions(scope),
                      ),
                      queryClient.ensureInfiniteQueryData(
                        errorGroupsQueryOptions(scope, {}),
                      ),
                      queryClient.ensureQueryData(servicesQueryOptions(scope)),
                    ]);
                    void queryClient.prefetchQuery(
                      previousOverviewQueryOptions(scope),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/overview/dashboard-page')
                    ).DashboardPage,
                  }),
                },
                {
                  path: 'applications',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    await queryClient.ensureQueryData(
                      applicationsQueryOptions(scope.project, scope),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/applications/applications-page')
                    ).ApplicationsPage,
                  }),
                },
                {
                  path: 'requests',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    await Promise.all([
                      queryClient.ensureQueryData(overviewQueryOptions(scope)),
                      queryClient.ensureQueryData(
                        operationsQueryOptions(scope),
                      ),
                    ]);
                    void queryClient.prefetchQuery(
                      previousOverviewQueryOptions(scope),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/requests/operations-page')
                    ).OperationsPage,
                  }),
                },
                {
                  path: 'requests/details',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const search = parseRequestSearch(
                      operationSearch,
                      args.request,
                    );
                    if (!search.operationId) {
                      throw new Response('Not found', { status: 404 });
                    }
                    const filters = { operationId: search.operationId };
                    await Promise.all([
                      queryClient.ensureQueryData(
                        overviewQueryOptions(scope, filters),
                      ),
                      queryClient.ensureQueryData(
                        operationsQueryOptions(scope),
                      ),
                      queryClient.ensureInfiniteQueryData(
                        requestListQueryOptions(scope, {
                          operationId: search.operationId,
                          status: search.status,
                          minDuration: search.minDuration,
                        }),
                      ),
                    ]);
                    void queryClient.prefetchQuery(
                      previousOverviewQueryOptions(scope, filters),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/requests/operation-page')
                    ).OperationPage,
                  }),
                },
                {
                  path: 'requests/:requestId',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      requestDetailQueryOptions(
                        projectOf(args),
                        param(args.params, 'requestId'),
                      ),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/requests/request-detail-page')
                    ).RequestDetailPage,
                  }),
                },
                {
                  path: 'profiler',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const applications = await queryClient.ensureQueryData(
                      applicationsQueryOptions(scope.project, scope),
                    );
                    // Runtime metrics are per application: default to the first.
                    const application =
                      scope.application ?? applications.items[0]?.id;
                    if (!application) return;
                    const { instance } = parseRequestSearch(
                      profilerSearch,
                      args.request,
                    );
                    const runtime = {
                      ...pickWindow(scope),
                      project: scope.project,
                      application,
                    };
                    await Promise.all([
                      queryClient.ensureQueryData(
                        runtimeInstancesQueryOptions(runtime),
                      ),
                      queryClient.ensureQueryData(
                        runtimeMetricsQueryOptions({ ...runtime, instance }),
                      ),
                    ]);
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/profiler/profiler-page')
                    ).ProfilerPage,
                  }),
                },
                {
                  path: 'jobs',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    await Promise.all([
                      queryClient.ensureQueryData(overviewQueryOptions(scope)),
                      queryClient.ensureQueryData(jobStatsQueryOptions(scope)),
                    ]);
                    void queryClient.prefetchQuery(
                      previousOverviewQueryOptions(scope),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/jobs/job-stats-page'))
                      .JobStatsPage,
                  }),
                },
                {
                  path: 'jobs/details',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const search = parseRequestSearch(
                      jobGroupSearch,
                      args.request,
                    );
                    if (!search.queue || !search.name) {
                      throw new Response('Not found', { status: 404 });
                    }
                    const filters = { queue: search.queue, name: search.name };
                    await Promise.all([
                      queryClient.ensureQueryData(
                        overviewQueryOptions(scope, filters),
                      ),
                      queryClient.ensureQueryData(jobStatsQueryOptions(scope)),
                      queryClient.ensureInfiniteQueryData(
                        jobListQueryOptions(scope, {
                          ...filters,
                          status: search.status,
                        }),
                      ),
                    ]);
                    void queryClient.prefetchQuery(
                      previousOverviewQueryOptions(scope, filters),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/jobs/job-group-page'))
                      .JobGroupPage,
                  }),
                },
                {
                  path: 'jobs/:jobId',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      jobDetailQueryOptions(
                        projectOf(args),
                        param(args.params, 'jobId'),
                      ),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/jobs/job-detail-page'))
                      .JobDetailPage,
                  }),
                },
                {
                  path: 'users',
                  loader: async (args) => {
                    const { q } = parseRequestSearch(usersSearch, args.request);
                    await queryClient.ensureQueryData(
                      usersQueryOptions(scopeOf(args), { search: q }),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/users/users-page'))
                      .UsersPage,
                  }),
                },
                {
                  path: 'users/:userId',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const userId = param(args.params, 'userId');
                    const { status } = parseRequestSearch(
                      userSearch,
                      args.request,
                    );
                    await Promise.all([
                      queryClient.ensureQueryData(
                        userQueryOptions(scope, userId),
                      ),
                      queryClient.ensureInfiniteQueryData(
                        requestListQueryOptions(scope, { userId, status }),
                      ),
                    ]);
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/users/user-page'))
                      .UserPage,
                  }),
                },
                {
                  path: 'spans',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const origin =
                      parseRequestSearch(spansSearch, args.request).origin ??
                      'manual';
                    await queryClient.ensureQueryData(
                      spansQueryOptions(scope, origin),
                    );
                    void queryClient.prefetchQuery(
                      previousSpansQueryOptions(scope, origin),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/spans/spans-page'))
                      .SpansPage,
                  }),
                },
                {
                  path: 'spans/details',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const search = parseRequestSearch(spanSearch, args.request);
                    const span = spanKeyOf(search);
                    if (!span) throw new Response('Not found', { status: 404 });
                    await Promise.all([
                      queryClient.ensureQueryData(
                        spanQueryOptions(scope, span),
                      ),
                      span.origin === 'manual'
                        ? queryClient.ensureInfiniteQueryData(
                            spanInvocationsQueryOptions(
                              scope,
                              span.name,
                              search.status,
                            ),
                          )
                        : queryClient.ensureQueryData(
                            spanSamplesQueryOptions(scope, span),
                          ),
                    ]);
                    void queryClient.prefetchQuery(
                      previousSpanQueryOptions(scope, span),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/spans/span-page'))
                      .SpanPage,
                  }),
                },
                {
                  path: 'services',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      servicesQueryOptions(scopeOf(args)),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/services/services-page')
                    ).ServicesPage,
                  }),
                },
                {
                  path: 'map',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      mapQueryOptions(scopeOf(args)),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/map/map-page'))
                      .MapPage,
                  }),
                },
                {
                  path: 'releases',
                  loader: async (args) => {
                    await queryClient.ensureInfiniteQueryData(
                      releasesQueryOptions(scopeOf(args)),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/releases/releases-page')
                    ).ReleasesPage,
                  }),
                },
                {
                  path: 'browser',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      browserAppsQueryOptions(projectOf(args)),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/browser/browser-apps-page')
                    ).BrowserAppsPage,
                  }),
                },
                {
                  path: 'browser/:appId',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      browserAppQueryOptions(
                        projectOf(args),
                        param(args.params, 'appId'),
                      ),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/browser/browser-app-page')
                    ).BrowserAppPage,
                  }),
                },
                {
                  path: 'errors',
                  loader: async (args) => {
                    const scope = scopeOf(args);
                    const filters = parseRequestSearch(
                      errorListSearch,
                      args.request,
                    );
                    await Promise.all([
                      queryClient.ensureQueryData(overviewQueryOptions(scope)),
                      queryClient.ensureInfiniteQueryData(
                        errorGroupsQueryOptions(scope, filters),
                      ),
                    ]);
                    void queryClient.prefetchQuery(
                      previousOverviewQueryOptions(scope),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/errors/error-groups-page')
                    ).ErrorGroupsPage,
                  }),
                },
                {
                  path: 'errors/:errorId',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      errorGroupQueryOptions(
                        param(args.params, 'errorId'),
                        scopeOf(args),
                      ),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/errors/error-group-page')
                    ).ErrorGroupPage,
                  }),
                },
                {
                  path: 'logs',
                  loader: async (args) => {
                    const filters = parseRequestSearch(
                      logsSearch,
                      args.request,
                    );
                    await queryClient.ensureInfiniteQueryData(
                      logsQueryOptions(scopeOf(args), filters),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/logs/logs-page'))
                      .LogsPage,
                  }),
                },
                {
                  path: 'traces/:traceId',
                  loader: async (args) => {
                    await queryClient.ensureQueryData(
                      traceQueryOptions(
                        projectOf(args),
                        param(args.params, 'traceId'),
                      ),
                    );
                  },
                  lazy: async () => ({
                    Component: (await import('@/features/traces/trace-page'))
                      .TracePage,
                  }),
                },
                {
                  path: 'keys',
                  middleware: [requirePermission('keys.manage')],
                  loader: async (args) => {
                    const project = projectOf(args);
                    await Promise.all([
                      queryClient.ensureInfiniteQueryData(
                        apiKeysQueryOptions(project),
                      ),
                      queryClient.ensureQueryData(
                        applicationsQueryOptions(project, scopeOf(args)),
                      ),
                    ]);
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/api-keys/api-keys-page')
                    ).ApiKeysPage,
                  }),
                },
                {
                  path: 'settings',
                  middleware: [requirePermission('projects.manage')],
                  loader: (args) => {
                    // The storage summary is secondary: don't hold the page for it.
                    void queryClient.prefetchQuery(
                      projectStorageQueryOptions(projectOf(args), undefined),
                    );
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/settings/settings-page')
                    ).SettingsPage,
                  }),
                },
                {
                  path: 'settings/storage',
                  middleware: [requirePermission('projects.manage')],
                  loader: async (args) => {
                    const project = projectOf(args);
                    const { application } = parseRequestSearch(
                      projectStorageSearch,
                      args.request,
                    );
                    await Promise.all([
                      queryClient.ensureQueryData(
                        projectStorageQueryOptions(project, application),
                      ),
                      queryClient.ensureQueryData(
                        storageTrimsQueryOptions(project),
                      ),
                    ]);
                  },
                  lazy: async () => ({
                    Component: (
                      await import('@/features/storage/project-storage-page')
                    ).ProjectStoragePage,
                  }),
                },
              ],
            },
            { path: '*', Component: NotFound },
          ],
        },
      ],
    },
  ],
  { basename: BASENAME || '/' },
);
