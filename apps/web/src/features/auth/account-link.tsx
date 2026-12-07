import { paths } from '@/lib/paths';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { sessionQueryOptions } from './queries';
export function AccountLink() {
  const { data } = useQuery(sessionQueryOptions());
  if (!data?.user) return null;
  return (
    <Link
      to={paths.changePassword}
      title="Account security"
      className="ml-auto min-w-0 max-w-48 text-right text-sm hover:text-primary"
    >
      <span className="block truncate">{data.user.displayName}</span>
      <span className="block text-xs capitalize text-muted-foreground">
        {data.user.role} · Account security
      </span>
    </Link>
  );
}
