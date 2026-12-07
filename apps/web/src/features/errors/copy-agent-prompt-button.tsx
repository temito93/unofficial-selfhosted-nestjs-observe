import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { traceQueryOptions } from '@/features/traces/queries';
import type { ErrorGroupDetailDto } from '@/lib/api/generated/api';
import { copyText } from '@/lib/clipboard';
import { useQueryClient } from '@tanstack/react-query';
import { BotIcon, CheckIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { buildAgentPrompt, type TraceContext } from './agent-prompt';

/**
 * Copies a Markdown brief of the error for a coding agent. It only reads the
 * collector (the sample's trace through the cached trace query) and writes the
 * clipboard: nothing is sent anywhere else.
 */
export function CopyAgentPromptButton({
  group,
  project,
  applicationName,
}: {
  group: ErrorGroupDetailDto;
  project: string;
  applicationName: string | null;
}) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const loadTrace = async (): Promise<TraceContext> => {
    if (!group.sampleTraceId) return { status: 'none' };
    try {
      const trace = await queryClient.fetchQuery(
        traceQueryOptions(project, group.sampleTraceId),
      );
      return { status: 'loaded', trace };
    } catch {
      return { status: 'unavailable' };
    }
  };

  const copy = () => {
    const prompt = loadTrace().then((trace) =>
      buildAgentPrompt({ group, applicationName, trace }),
    );
    copyText(prompt).then(
      () => {
        setCopied(true);
        toast.success('Agent prompt copied to the clipboard');
      },
      async (error: unknown) => {
        toast.error('Could not copy the agent prompt', {
          description:
            error instanceof Error && error.message
              ? error.message
              : 'The browser refused clipboard access.',
        });
        setFallback(await prompt.catch(() => null));
      },
    );
  };

  return (
    <>
      <Button variant="outline" size="lg" onClick={copy}>
        {copied ? <CheckIcon className="text-teal" /> : <BotIcon />}
        Copy agent prompt
      </Button>
      <Dialog
        open={fallback !== null}
        onOpenChange={(open) => (open ? null : setFallback(null))}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Agent prompt</DialogTitle>
            <DialogDescription>
              The clipboard is not available. Select the text and copy it
              manually.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            readOnly
            value={fallback ?? ''}
            onFocus={(event) => event.currentTarget.select()}
            className="h-80 font-mono text-xs"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
