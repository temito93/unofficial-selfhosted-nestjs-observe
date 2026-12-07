import { FormError } from '@/components/form';
import { Button } from '@/components/ui/button';
import { paths } from '@/lib/paths';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { PasswordChangeForm } from './password-change-form';
import { sessionQueryOptions, signOutEverywhereMutation } from './queries';
import { SignOutButton } from './sign-out-button';

export function ChangePasswordPage() {
  const { data: session } = useSuspenseQuery(sessionQueryOptions());
  const client = useQueryClient();
  const navigate = useNavigate();
  const revoke = useMutation(signOutEverywhereMutation());
  const forced = session.user?.mustChangePassword;
  return (
    <main className="grid min-h-svh place-items-center px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-6">
        <div>
          <h1 className="text-xl font-semibold">
            {forced ? 'Choose your own password' : 'Account security'}
          </h1>
          <p className="mt-2 break-words text-sm text-muted-foreground">
            {session.user?.email} · {session.user?.role}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {forced
              ? 'Replace your temporary password before opening the dashboard.'
              : 'Changing your password also signs out your other browsers.'}
          </p>
        </div>
        <PasswordChangeForm
          forced={forced}
          className="rounded-xl border bg-card p-6"
          onSuccess={async () => {
            client.clear();
            await client.fetchQuery(sessionQueryOptions());
            await navigate(paths.projects, { replace: true });
          }}
        />
        {!forced ? (
          <>
            <Button
              variant="outline"
              disabled={revoke.isPending || revoke.isSuccess}
              onClick={() => revoke.mutate()}
            >
              {revoke.isSuccess
                ? 'Other browser sessions ended'
                : 'Sign out your other browsers'}
            </Button>
            <FormError error={revoke.error} />
            <Link
              className="text-sm text-primary hover:underline"
              to={paths.projects}
            >
              Back to projects
            </Link>
          </>
        ) : null}
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Sign out of this browser</span>
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
