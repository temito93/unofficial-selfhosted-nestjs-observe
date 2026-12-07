import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PasswordChangeForm } from './password-change-form';
import { sessionQueryOptions } from './queries';

export function ChangePasswordDialog() {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Change password
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={!pending}
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            Enter your current password and choose a new one. Your other browser
            sessions will be signed out.
          </DialogDescription>
        </DialogHeader>
        <PasswordChangeForm
          onPendingChange={setPending}
          onCancel={() => setOpen(false)}
          onSuccess={() => {
            setOpen(false);
            void client.invalidateQueries({
              queryKey: sessionQueryOptions().queryKey,
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
