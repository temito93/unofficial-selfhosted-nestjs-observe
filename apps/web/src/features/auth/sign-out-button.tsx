import { Button } from '@/components/ui/button';
import { paths } from '@/lib/paths';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOutIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { logoutMutation, sessionQueryOptions } from './queries';

/** Revoke this browser’s individual user session. */
export function SignOutButton() {
  const { data: session } = useQuery(sessionQueryOptions());
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    ...logoutMutation(),
    onSuccess: async () => {
      // Cancel and clear before navigation: clearing afterwards can cancel the login loader.
      await queryClient.cancelQueries();
      queryClient.clear();
      await navigate(paths.login, { replace: true });
    },
    onError: () => toast.error('Could not sign out'),
  });

  if (!session?.enabled) return null;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Sign out"
      title="Sign out"
      disabled={logout.isPending}
      onClick={() => logout.mutate()}
    >
      <LogOutIcon />
    </Button>
  );
}
