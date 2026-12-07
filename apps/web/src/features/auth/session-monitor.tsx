import { paths } from '@/lib/paths';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useRevalidator } from 'react-router';
import { loginHref } from './login-path';
import { hasPermission, pagePermission } from './permissions';
import { sessionQueryOptions } from './queries';

/** Poll/focus refresh catches access changes from another browser or API instance. */
export function SessionMonitor() {
  const { data } = useQuery(sessionQueryOptions());
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { revalidate } = useRevalidator();
  const previous = useRef<string | undefined>(undefined);
  const identity = data?.user
    ? `${data.user.id}:${data.user.role}:${data.user.isActive}:${data.user.mustChangePassword}`
    : undefined;
  useEffect(() => {
    if (!data?.enabled) return;
    if (!data.authenticated) {
      void client.cancelQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      void navigate(loginHref(location.pathname + location.search), {
        replace: true,
      });
    } else if (data.user?.mustChangePassword) {
      void navigate(paths.changePassword, { replace: true });
    } else if (previous.current && previous.current !== identity) {
      void client.cancelQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      const required = pagePermission(location.pathname);
      if (required && !hasPermission(data, required))
        void navigate(paths.projects, { replace: true });
      else void revalidate();
    }
    previous.current = identity;
  }, [
    data,
    identity,
    client,
    navigate,
    location.pathname,
    location.search,
    revalidate,
  ]);
  return null;
}
