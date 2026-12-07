import { ConfirmDialog } from '@/components/confirm-dialog';
import { MessageRow, TableFrame } from '@/components/data/data-table';
import { Field, FormError } from '@/components/form';
import {
  Page,
  PageActions,
  PageHeader,
  PageSection,
  PageTitle,
} from '@/components/page';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ChangePasswordDialog } from '@/features/auth/change-password-dialog';
import { sessionQueryOptions } from '@/features/auth/queries';
import type { ConsoleUserDto, ConsoleUserRole } from '@/lib/api/generated/api';
import {
  useMutation,
  useQueryClient,
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { UserPlusIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  consoleAuditQueryOptions,
  consoleUsersQueryOptions,
  createConsoleUserMutation,
  resetConsolePasswordMutation,
  updateConsoleUserMutation,
} from './queries';

const roles: ConsoleUserRole[] = ['superadmin', 'admin', 'viewer'];
function RoleSelect({
  value,
  onChange,
  id,
  label,
}: {
  value: ConsoleUserRole;
  onChange: (value: ConsoleUserRole) => void;
  id: string;
  label?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(value) => {
        if (roles.includes(value as ConsoleUserRole))
          onChange(value as ConsoleUserRole);
      }}
    >
      <SelectTrigger aria-label={label} id={id} className="w-full capitalize">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((role) => (
          <SelectItem key={role} value={role} className="capitalize">
            {role}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
type Action =
  | { kind: 'role'; user: ConsoleUserDto; role: ConsoleUserRole }
  | { kind: 'status' | 'reset'; user: ConsoleUserDto }
  | null;

export function ConsoleUsersPage() {
  const client = useQueryClient();
  const { data: session } = useSuspenseQuery(sessionQueryOptions());
  const users = useSuspenseInfiniteQuery(consoleUsersQueryOptions());
  const audit = useSuspenseInfiniteQuery(consoleAuditQueryOptions());
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<ConsoleUserRole>('viewer');
  const [action, setAction] = useState<Action>(null);
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['console-users'] }),
      client.invalidateQueries({ queryKey: sessionQueryOptions().queryKey }),
    ]);
  const create = useMutation({
    ...createConsoleUserMutation(),
    onSuccess: async (result) => {
      setCreating(false);
      setEmail('');
      setName('');
      setRole('viewer');
      toast.success(result.message);
      create.reset();
      await refresh();
    },
  });
  const update = useMutation({
    ...updateConsoleUserMutation(),
    onSuccess: async () => {
      setAction(null);
      toast.success('User access updated');
      await refresh();
    },
  });
  const reset = useMutation({
    ...resetConsolePasswordMutation(),
    onSuccess: async (result) => {
      setAction(null);
      toast.success(result.message);
      reset.reset();
      await refresh();
    },
  });
  const allUsers = users.data.pages.flatMap((page) => page.items);
  const allEvents = audit.data.pages.flatMap((page) => page.items);
  const emailOf = (id: string | null) =>
    id ? (allUsers.find((user) => user.id === id)?.email ?? id) : 'System';
  return (
    <Page>
      <PageHeader>
        <PageTitle subtitle="Internal console access. Only Superadmins can manage people and roles.">
          Access & users
        </PageTitle>
        <PageActions>
          <Button
            variant="inverse"
            onClick={() => {
              create.reset();
              setCreating(true);
            }}
          >
            <UserPlusIcon />
            Add user
          </Button>
        </PageActions>
      </PageHeader>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
        <strong className="text-foreground">Superadmin</strong> manages people
        and collector settings.{' '}
        <strong className="text-foreground">Admin</strong> manages projects,
        applications and API keys.{' '}
        <strong className="text-foreground">Viewer</strong> reads telemetry. New
        users must replace their temporary password at first sign-in.
      </p>
      <TableFrame
        footer={
          <Button
            variant="ghost"
            disabled={!users.hasNextPage || users.isFetchingNextPage}
            onClick={() => void users.fetchNextPage()}
          >
            {users.isFetchingNextPage
              ? 'Loading…'
              : users.hasNextPage
                ? 'Load more users'
                : 'All users loaded'}
          </Button>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Access</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {allUsers.map((user) => (
              <TableRow key={user.id}>
                <TableCell>
                  <p className="font-medium">
                    {user.displayName}
                    {user.id === session.user?.id ? ' (you)' : ''}
                  </p>
                  <p className="mt-1 max-w-xs break-all text-xs text-muted-foreground">
                    {user.email}
                  </p>
                </TableCell>
                <TableCell>
                  {user.id === session.user?.id ? (
                    <span className="text-sm capitalize">{user.role}</span>
                  ) : (
                    <RoleSelect
                      id={'role-' + user.id}
                      label={`Role for ${user.email}`}
                      value={user.role}
                      onChange={(role) => {
                        update.reset();
                        setAction({ kind: 'role', user, role });
                      }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <p
                    className={
                      user.isActive ? 'text-status-ok' : 'text-muted-foreground'
                    }
                  >
                    {user.isActive ? 'Active' : 'Disabled'}
                  </p>
                  {user.mustChangePassword ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Password change required
                    </p>
                  ) : null}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-2">
                    {user.id === session.user?.id ? (
                      <ChangePasswordDialog />
                    ) : (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            update.reset();
                            setAction({ kind: 'status', user });
                          }}
                        >
                          {user.isActive ? 'Disable' : 'Enable'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            reset.reset();
                            setAction({ kind: 'reset', user });
                          }}
                        >
                          Reset password
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!allUsers.length ? (
              <MessageRow colSpan={4}>No users found.</MessageRow>
            ) : null}
          </TableBody>
        </Table>
      </TableFrame>
      <PageSection title="Security history">
        <TableFrame
          footer={
            <Button
              variant="ghost"
              disabled={!audit.hasNextPage || audit.isFetchingNextPage}
              onClick={() => void audit.fetchNextPage()}
            >
              {audit.isFetchingNextPage
                ? 'Loading…'
                : audit.hasNextPage
                  ? 'Load more events'
                  : 'All events loaded'}
            </Button>
          }
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>User</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allEvents.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {new Date(event.createdAt).toLocaleString()}
                  </TableCell>
                  <TableCell>{event.action.replaceAll('_', ' ')}</TableCell>
                  <TableCell className="max-w-xs break-all text-xs">
                    {emailOf(event.actorId)}
                  </TableCell>
                  <TableCell className="max-w-xs break-all text-xs">
                    {emailOf(event.targetUserId)}
                  </TableCell>
                </TableRow>
              ))}
              {!allEvents.length ? (
                <MessageRow colSpan={4}>No security events yet.</MessageRow>
              ) : null}
            </TableBody>
          </Table>
        </TableFrame>
      </PageSection>
      <Dialog
        open={creating}
        onOpenChange={(open) => !create.isPending && setCreating(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              Give an internal team member access. Public registration is
              disabled. A temporary password will be emailed to the user.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate({ email, displayName: name, role });
            }}
          >
            <Field label="Display name" htmlFor="user-name">
              <Input
                id="user-name"
                autoComplete="off"
                maxLength={100}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Email" htmlFor="user-email">
              <Input
                id="user-email"
                type="email"
                autoComplete="off"
                maxLength={254}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Role" htmlFor="user-role">
              <RoleSelect id="user-role" value={role} onChange={setRole} />
            </Field>
            <FormError error={create.error} />
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                disabled={create.isPending}
                onClick={() => setCreating(false)}
              >
                Cancel
              </Button>
              <Button
                variant="inverse"
                type="submit"
                disabled={create.isPending}
              >
                {create.isPending ? 'Creating…' : 'Create user'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !update.isPending && !reset.isPending) setAction(null);
        }}
        title={
          action?.kind === 'reset'
            ? 'Reset password?'
            : action?.kind === 'role'
              ? 'Change user role?'
              : action?.user.isActive
                ? 'Disable this user?'
                : 'Enable this user?'
        }
        confirmLabel="Confirm change"
        pending={update.isPending || reset.isPending}
        error={action?.kind === 'reset' ? reset.error : update.error}
        onConfirm={() => {
          if (!action) return;
          if (action.kind === 'reset') reset.mutate(action.user.id);
          else
            update.mutate({
              id: action.user.id,
              ...(action.kind === 'role'
                ? { role: action.role }
                : { isActive: !action.user.isActive }),
            });
        }}
      >
        <p className="break-all">{action?.user.email}</p>
        <p>
          {action?.kind === 'reset'
            ? 'All of this user’s sessions will end. A temporary password will be emailed to this user. They must replace it before accessing the dashboard.'
            : action?.kind === 'role'
              ? `Their new role will be ${action.role}. Permissions apply immediately to every session.`
              : action?.user.isActive
                ? 'All sessions will end and sign-in will be blocked.'
                : 'This user will be able to sign in again.'}
        </p>
        <p>The last active Superadmin cannot be disabled or demoted.</p>
      </ConfirmDialog>
    </Page>
  );
}
