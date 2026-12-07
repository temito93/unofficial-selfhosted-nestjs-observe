import { Field, FormError } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { changePasswordMutation } from './queries';

/** Shared by optional account changes and the mandatory temporary-password screen. */
export function PasswordChangeForm({
  forced = false,
  onSuccess,
  onCancel,
  onPendingChange,
  className,
}: {
  forced?: boolean;
  onSuccess: () => void | Promise<void>;
  onCancel?: () => void;
  onPendingChange?: (pending: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const change = useMutation({
    ...changePasswordMutation(),
    onSuccess: async () => {
      setCurrent('');
      setNew('');
      setConfirmation('');
      toast.success('Password changed successfully');
      await onSuccess();
    },
    onSettled: () => onPendingChange?.(false),
  });
  const valid =
    !!currentPassword &&
    [...newPassword].length >= 12 &&
    newPassword.length <= 1024 &&
    newPassword === confirmation &&
    newPassword !== currentPassword;
  return (
    <form
      className={cn('flex flex-col gap-5', className)}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || change.isPending) return;
        onPendingChange?.(true);
        change.mutate({ currentPassword, newPassword });
      }}
    >
      <Field
        label={forced ? 'Temporary password' : 'Current password'}
        htmlFor={`${id}-current`}
      >
        <Input
          id={`${id}-current`}
          type="password"
          autoComplete="current-password"
          required
          disabled={change.isPending}
          value={currentPassword}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </Field>
      <Field
        label="New password"
        htmlFor={`${id}-new`}
        hint="Use at least 12 characters."
      >
        <Input
          id={`${id}-new`}
          type="password"
          autoComplete="new-password"
          maxLength={1024}
          required
          disabled={change.isPending}
          value={newPassword}
          onChange={(event) => setNew(event.target.value)}
        />
      </Field>
      <Field label="Confirm new password" htmlFor={`${id}-confirmation`}>
        <Input
          id={`${id}-confirmation`}
          type="password"
          autoComplete="new-password"
          maxLength={1024}
          required
          disabled={change.isPending}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
      </Field>
      {confirmation && confirmation !== newPassword ? (
        <p role="alert" className="text-sm text-destructive">
          Passwords do not match.
        </p>
      ) : null}
      {newPassword && newPassword === currentPassword ? (
        <p role="alert" className="text-sm text-destructive">
          Choose a different new password.
        </p>
      ) : null}
      <FormError error={change.error} />
      <div className="flex flex-wrap justify-end gap-3">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            disabled={change.isPending}
            onClick={onCancel}
          >
            Cancel
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="inverse"
          disabled={!valid || change.isPending}
          className={onCancel ? undefined : 'w-full'}
        >
          {change.isPending ? 'Saving…' : 'Save password'}
        </Button>
      </div>
    </form>
  );
}
