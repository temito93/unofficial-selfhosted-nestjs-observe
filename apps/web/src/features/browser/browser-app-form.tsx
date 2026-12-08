import { Field, FormError } from '@/components/form';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useState } from 'react';
import { parseOrigins } from './vitals';

export interface BrowserAppFormValues {
  name: string;
  allowedOrigins: string[];
  retentionDays: number;
  enabled: boolean;
}

/** Create/edit dialog of a browser app: name, allowed origins, retention, on/off. */
export function BrowserAppFormDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initial,
  showEnabled,
  pending,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  initial: BrowserAppFormValues;
  showEnabled: boolean;
  pending: boolean;
  error: unknown;
  onSubmit: (values: BrowserAppFormValues) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? (
          <BrowserAppForm
            title={title}
            submitLabel={submitLabel}
            initial={initial}
            showEnabled={showEnabled}
            pending={pending}
            error={error}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function BrowserAppForm({
  title,
  submitLabel,
  initial,
  showEnabled,
  pending,
  error,
  onCancel,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initial: BrowserAppFormValues;
  showEnabled: boolean;
  pending: boolean;
  error: unknown;
  onCancel: () => void;
  onSubmit: (values: BrowserAppFormValues) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [origins, setOrigins] = useState(initial.allowedOrigins.join('\n'));
  const [retention, setRetention] = useState(String(initial.retentionDays));
  const [enabled, setEnabled] = useState(initial.enabled);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          name: name.trim(),
          allowedOrigins: parseOrigins(origins),
          retentionDays: Number(retention),
          enabled,
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          The page sends beacons with this app's public key, and only from the
          origins listed here. Backend API keys never go to a browser.
        </DialogDescription>
      </DialogHeader>
      <Field label="Name" htmlFor="browser-app-name">
        <Input
          id="browser-app-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={100}
          autoFocus
          placeholder="merchant-front"
        />
      </Field>
      <Field
        label="Allowed origins"
        htmlFor="browser-app-origins"
        hint="One exact origin per line, e.g. https://merchant.example.com (no path, no wildcard)."
      >
        <Textarea
          id="browser-app-origins"
          value={origins}
          onChange={(event) => setOrigins(event.target.value)}
          rows={3}
          placeholder="http://localhost:4003"
        />
      </Field>
      <Field
        label="Retention (days)"
        htmlFor="browser-app-retention"
        hint="Views, requests and errors older than this are deleted (1–90)."
      >
        <Input
          id="browser-app-retention"
          type="number"
          min={1}
          max={90}
          value={retention}
          onChange={(event) => setRetention(event.target.value)}
          required
        />
      </Field>
      {showEnabled ? (
        <label className="flex items-center gap-3 text-sm">
          <Switch checked={enabled} onCheckedChange={setEnabled} />
          Accept beacons
        </label>
      ) : null}
      <FormError error={error} />
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="inverse" size="lg" disabled={pending}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
