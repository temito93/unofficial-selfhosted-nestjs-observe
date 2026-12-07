import { Field, FormError } from '@/components/form';
import { Panel, PanelBody, PanelHeader } from '@/components/panel';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';
import { EyeIcon, MailIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  previewWeeklyEmailMutation,
  updateWeeklyEmailMutation,
  weeklyEmailSettingsQueryOptions,
} from './queries';
import { parseRecipients } from './recipients';

export function WeeklyEmailPanel() {
  const client = useQueryClient();
  const { data } = useSuspenseQuery(weeklyEmailSettingsQueryOptions());
  const [input, setInput] = useState(data.recipients.join('\n'));
  const [showPreview, setShowPreview] = useState(false);
  const recipients = parseRecipients(input);
  const dirty = JSON.stringify(recipients) !== JSON.stringify(data.recipients);
  const save = useMutation({
    ...updateWeeklyEmailMutation(),
    onSuccess: (next) => {
      client.setQueryData(weeklyEmailSettingsQueryOptions().queryKey, next);
      setInput(next.recipients.join('\n'));
      toast.success(
        next.recipients.length
          ? 'Weekly report recipients saved'
          : 'Weekly emails disabled',
      );
    },
  });
  const preview = useMutation({
    ...previewWeeklyEmailMutation(),
    onSuccess: () => setShowPreview(true),
  });
  const active =
    data.recipients.length > 0 &&
    data.workerEnabled &&
    data.smtpStatus === 'ready';
  return (
    <Panel>
      <PanelHeader
        title="Weekly email report"
        aside={
          <span
            className={
              active
                ? 'text-sm text-status-ok'
                : 'text-sm text-muted-foreground'
            }
          >
            {active
              ? 'Scheduled'
              : data.recipients.length
                ? 'Not sending'
                : 'Off'}
          </span>
        }
      />
      <PanelBody className="flex flex-col gap-6">
        <div className="flex items-start gap-3">
          <MailIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <div className="max-w-2xl text-sm leading-relaxed">
            <p>
              A weekly view of requests, errors and latency across every
              project, compared with the week before.
            </p>
            <p className="mt-2 text-muted-foreground">
              {data.schedule}
              {data.country
                ? ` · ${new Intl.DisplayNames(['en'], { type: 'region' }).of(data.country) ?? data.country}`
                : ''}
              . Reporting weeks run Monday to Monday in {data.timeZone}.
            </p>
          </div>
        </div>
        {!data.workerEnabled ? (
          <p role="status" className="text-sm text-muted-foreground">
            The email worker is disabled in this deployment.
          </p>
        ) : null}
        {data.smtpStatus !== 'ready' ? (
          <p
            role="status"
            className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground"
          >
            {data.smtpStatus === 'not_configured'
              ? 'Email delivery is not configured. Configure the MAILER_SMTP_* and MAILER_FROM environment values, plus OBSERVE_DASHBOARD_URL.'
              : 'Email delivery configuration is incomplete. Check the SMTP credentials, sender and dashboard URL.'}
          </p>
        ) : null}
        <form
          className="flex max-w-2xl flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(recipients);
          }}
        >
          <Field
            htmlFor="weekly-email-recipients"
            label={`Recipients · ${recipients.length} / 20`}
            hint={
              <>
                One email per line, for example{' '}
                <span className="font-mono">ops@example.com</span> and{' '}
                <span className="font-mono">engineering@example.com</span> on
                separate lines. Everyone receives the same report. Clear the
                list to stop sending.
              </>
            }
          >
            <Textarea
              id="weekly-email-recipients"
              rows={4}
              maxLength={5200}
              autoComplete="off"
              spellCheck={false}
              placeholder={'ops@example.com\nengineering@example.com'}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              aria-invalid={recipients.length > 20}
            />
          </Field>
          {recipients.length > 20 ? (
            <p role="alert" className="text-sm text-destructive">
              Use at most 20 recipients.
            </p>
          ) : null}
          <FormError error={save.error} />
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              variant="inverse"
              disabled={save.isPending || !dirty || recipients.length > 20}
            >
              {save.isPending ? 'Saving…' : 'Save recipients'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={preview.isPending}
              onClick={() => {
                preview.reset();
                preview.mutate();
              }}
            >
              <EyeIcon />
              {preview.isPending ? 'Preparing preview…' : 'Preview email'}
            </Button>
          </div>
        </form>
        <FormError error={preview.error} />
        {showPreview && preview.data ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{preview.data.subject}</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowPreview(false);
                  preview.reset();
                }}
              >
                Close preview
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Preview only — no email is sent.
            </p>
            <iframe
              title="Weekly email preview"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={preview.data.html}
              className="h-[760px] w-full rounded-xl border bg-black"
            />
          </div>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
