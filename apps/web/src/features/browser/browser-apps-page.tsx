import { ConfirmDialog } from '@/components/confirm-dialog';
import {
  MessageRow,
  TableFrame,
  stretchedLink,
} from '@/components/data/data-table';
import { RelativeTime } from '@/components/data/relative-time';
import { Page, PageActions, PageHeader } from '@/components/page';
import { CountBadge } from '@/components/panel';
import { ScopedLink } from '@/components/scoped-link';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermission } from '@/features/auth/use-permission';
import { ProjectTitle } from '@/features/projects/project-title';
import type { BrowserAppDto } from '@/lib/api/generated/api';
import { copyText } from '@/lib/clipboard';
import { paths } from '@/lib/paths';
import { useProjectRef } from '@/lib/scope-hooks';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { CopyIcon, EllipsisVerticalIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BrowserAppFormDialog } from './browser-app-form';
import {
  browserAppsQueryOptions,
  createBrowserAppMutation,
  deleteBrowserAppMutation,
  rotateBrowserKeyMutation,
  updateBrowserAppMutation,
} from './queries';

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; app: BrowserAppDto }
  | { kind: 'rotate'; app: BrowserAppDto }
  | { kind: 'delete'; app: BrowserAppDto }
  | null;

export function BrowserAppsPage() {
  const manage = usePermission('projects.manage');
  const project = useProjectRef();
  const { data: apps } = useSuspenseQuery(browserAppsQueryOptions(project));
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['browser-apps'] });

  const create = useMutation({
    ...createBrowserAppMutation(project),
    onSuccess: async () => {
      await invalidate();
      toast.success('Browser app created');
      close();
    },
  });
  const update = useMutation({
    ...updateBrowserAppMutation(project),
    onSuccess: async () => {
      await invalidate();
      toast.success('Browser app updated');
      close();
    },
  });
  const rotate = useMutation({
    ...rotateBrowserKeyMutation(project),
    onSuccess: async () => {
      await invalidate();
      toast.success('Public key replaced: deploy the new one');
      close();
    },
  });
  const remove = useMutation({
    ...deleteBrowserAppMutation(project),
    onSuccess: async () => {
      await invalidate();
      toast.success('Browser app deleted');
      close();
    },
  });

  const copyKey = (key: string) =>
    copyText(key).then(
      () => toast.success('Public key copied'),
      () => toast.error('Could not copy to the clipboard'),
    );

  return (
    <Page>
      <PageHeader>
        <ProjectTitle subtitle="Web front ends: page views, Web Vitals, fetch requests and errors, joined to backend traces.">
          Browser apps <CountBadge>{apps.length}</CountBadge>
        </ProjectTitle>
        <PageActions>
          {manage ? (
            <Button
              variant="inverse"
              size="xl"
              onClick={() => setDialog({ kind: 'create' })}
            >
              <PlusIcon /> Create browser app
            </Button>
          ) : null}
        </PageActions>
      </PageHeader>

      {apps.length === 0 ? (
        <EmptyState title="No browser apps yet" className="py-16">
          Create one per web front end, then set its public key and this
          collector's URL in the front end's environment.
        </EmptyState>
      ) : (
        <TableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Public key</TableHead>
                <TableHead>Allowed origins</TableHead>
                <TableHead className="text-right">Retention</TableHead>
                <TableHead>Last beacon</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {apps.map((app) => (
                <TableRow key={app.id} className="relative">
                  <TableCell className="font-medium">
                    <ScopedLink
                      to={paths.browserApp(project, app.id)}
                      className={stretchedLink}
                    >
                      {app.name}
                    </ScopedLink>
                    {app.enabled ? null : (
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground uppercase">
                        disabled
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      className="relative z-10 inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => void copyKey(app.publicKey)}
                      aria-label={`Copy the public key of ${app.name}`}
                    >
                      {app.publicKey.slice(0, 11)}…
                      <CopyIcon className="size-3" />
                    </button>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {app.allowedOrigins.length
                      ? app.allowedOrigins.join(', ')
                      : 'none (no beacon accepted)'}
                  </TableCell>
                  <TableCell className="text-right font-mono text-[13px]">
                    {app.retentionDays} d
                  </TableCell>
                  <TableCell>
                    {app.lastSeenAt ? (
                      <RelativeTime iso={app.lastSeenAt} />
                    ) : (
                      'never'
                    )}
                  </TableCell>
                  <TableCell>
                    {manage ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="relative z-10"
                            aria-label={`Actions for ${app.name}`}
                          >
                            <EllipsisVerticalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => setDialog({ kind: 'edit', app })}
                          >
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => setDialog({ kind: 'rotate', app })}
                          >
                            Replace public key
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setDialog({ kind: 'delete', app })}
                          >
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
              {apps.length === 0 ? (
                <MessageRow colSpan={6}>No browser apps</MessageRow>
              ) : null}
            </TableBody>
          </Table>
        </TableFrame>
      )}

      <BrowserAppFormDialog
        open={dialog?.kind === 'create'}
        onOpenChange={(open) => (open ? null : close())}
        title="Create browser app"
        submitLabel="Create"
        initial={{
          name: '',
          allowedOrigins: [],
          retentionDays: 14,
          enabled: true,
        }}
        showEnabled={false}
        pending={create.isPending}
        error={create.error}
        onSubmit={({ name, allowedOrigins, retentionDays }) =>
          create.mutate({ name, allowedOrigins, retentionDays })
        }
      />
      <BrowserAppFormDialog
        open={dialog?.kind === 'edit'}
        onOpenChange={(open) => (open ? null : close())}
        title="Edit browser app"
        submitLabel="Save"
        initial={
          dialog?.kind === 'edit'
            ? dialog.app
            : { name: '', allowedOrigins: [], retentionDays: 14, enabled: true }
        }
        showEnabled
        pending={update.isPending}
        error={update.error}
        onSubmit={(values) =>
          dialog?.kind === 'edit'
            ? update.mutate({ appId: dialog.app.id, ...values })
            : undefined
        }
      />
      <ConfirmDialog
        open={dialog?.kind === 'rotate'}
        onOpenChange={(open) => (open ? null : close())}
        title="Replace the public key?"
        confirmLabel="Replace key"
        pending={rotate.isPending}
        error={rotate.error}
        onConfirm={() =>
          dialog?.kind === 'rotate' ? rotate.mutate(dialog.app.id) : undefined
        }
      >
        Pages still built with the old key stop sending at once (401), until
        they are deployed with the new one.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onOpenChange={(open) => (open ? null : close())}
        title="Delete this browser app?"
        confirmLabel="Delete"
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          dialog?.kind === 'delete' ? remove.mutate(dialog.app.id) : undefined
        }
      >
        Its views, requests and errors are deleted with it, and its key is
        refused from now on.
      </ConfirmDialog>
    </Page>
  );
}
