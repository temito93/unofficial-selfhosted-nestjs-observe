import { Field, FormError } from '@/components/form';
import { LogoMark } from '@/components/layout/logo-mark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { paths } from '@/lib/paths';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { safeNext } from './login-path';
import { loginMutation, sessionQueryOptions } from './queries';

export function LoginPage() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { data: status } = useSuspenseQuery(sessionQueryOptions());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({
    ...loginMutation(),
    onSuccess: async () => {
      client.clear();
      const session = await client.fetchQuery(sessionQueryOptions());
      await navigate(
        session.user?.mustChangePassword
          ? paths.changePassword
          : safeNext(search.get('next')),
        { replace: true },
      );
    },
    onError: () => setPassword(''),
  });
  return (
    <main className="grid min-h-svh place-items-center px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <LogoMark className="size-10" />
          <div>
            <h1 className="text-xl font-semibold">
              {status.setupRequired ? 'Set up administrator access' : 'Sign in'}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {status.setupRequired
                ? 'The first Superadmin must be created by your database administrator.'
                : 'Use your internal console account.'}
            </p>
          </div>
        </div>
        {status.setupRequired ? (
          <div className="rounded-xl border bg-card p-6 text-sm leading-relaxed">
            <p>
              Ask your database administrator to apply the first-Superadmin SQL
              from the deployment instructions to this collector’s database.
              There is no public registration or package-manager bootstrap
              command.
            </p>
            <Button
              className="mt-5"
              variant="outline"
              onClick={() =>
                void client.invalidateQueries({
                  queryKey: sessionQueryOptions().queryKey,
                })
              }
            >
              Check setup again
            </Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-5 rounded-xl border bg-card p-6"
            onSubmit={(e) => {
              e.preventDefault();
              login.mutate({ email, password });
            }}
          >
            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                type="email"
                autoComplete="username"
                autoFocus
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={1024}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <FormError error={login.error} />
            <Button
              type="submit"
              variant="inverse"
              size="lg"
              disabled={login.isPending || !email || !password}
            >
              {login.isPending ? 'Signing in…' : 'Sign in'}
            </Button>
            <p className="text-xs text-muted-foreground">
              Need access or a password reset? Contact your Superadmin.
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
