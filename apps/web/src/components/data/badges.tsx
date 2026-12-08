import type { LogLevel } from '@/lib/api/generated/api';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

const pill =
  'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 font-mono text-xs font-semibold leading-none whitespace-nowrap';

const methodTone: Record<string, string> = {
  GET: 'text-teal',
  POST: 'text-foreground',
  PUT: 'text-chart-4',
  PATCH: 'text-chart-4',
  DELETE: 'text-primary',
};

/** HTTP method as colored monospace text (GET teal, POST bold, DELETE red…). */
export function MethodBadge({
  method,
  variant = 'text',
}: {
  method: string | null;
  /** `chip` adds a grey background, as in compact lists. */
  variant?: 'text' | 'chip';
}) {
  if (!method) return null;
  const upper = method.toUpperCase();
  return (
    <span
      className={cn(
        'shrink-0 font-mono text-xs font-bold',
        methodTone[upper] ?? 'text-muted-foreground',
        variant === 'chip' && 'rounded bg-secondary px-1.5 py-0.5',
      )}
    >
      {upper}
    </span>
  );
}

/** A dot + label pill. `tone` picks the colors; the label always carries the meaning. */
export function DotPill({
  tone,
  children,
  className,
}: {
  tone: 'neutral' | 'error' | 'ok' | 'warn';
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        pill,
        tone === 'error' && 'border-primary/50 bg-primary/10 text-primary',
        tone === 'ok' && 'border-teal/40 bg-teal/10 text-foreground',
        tone === 'warn' &&
          'border-status-warn/40 bg-status-warn/10 text-status-warn',
        tone === 'neutral' && 'border-border bg-secondary text-foreground',
        className,
      )}
    >
      <span
        className={cn(
          'size-1.5 rounded-full',
          tone === 'error' && 'bg-primary',
          tone === 'ok' && 'bg-teal',
          tone === 'warn' && 'bg-status-warn',
          tone === 'neutral' && 'bg-muted-foreground',
        )}
        aria-hidden
      />
      {children}
    </span>
  );
}

export function StatusCodeBadge({ code }: { code: number | null }) {
  if (code === null) return <span className="text-muted-foreground">–</span>;
  if (code >= 500) {
    return (
      <span
        className={cn(
          pill,
          'border-[#ea2845]/45 bg-[#ea2845]/10 text-[#f25a72]',
        )}
      >
        <span
          className="size-1.5 rounded-full bg-[#ea2845] shadow-[0_0_0_2px_rgba(234,40,69,0.25)]"
          aria-hidden
        />
        {code}
      </span>
    );
  }
  if (code >= 400) {
    return (
      <span
        className={cn(
          pill,
          'border-[#fa8b9c]/35 bg-[#fa8b9c]/10 text-rose-700 dark:text-[#fa8b9c]',
        )}
      >
        <span className="size-1.5 rounded-full bg-[#fa8b9c]" aria-hidden />
        {code}
      </span>
    );
  }
  return <DotPill tone="neutral">{code}</DotPill>;
}

export function JobStatusBadge({
  status,
}: {
  status: 'completed' | 'failed' | null;
}) {
  if (status === null) return <DotPill tone="neutral">unknown</DotPill>;
  return (
    <DotPill tone={status === 'failed' ? 'error' : 'neutral'}>{status}</DotPill>
  );
}

export function RequestOutcomeBadge({ hasError }: { hasError: boolean }) {
  return (
    <DotPill tone={hasError ? 'error' : 'neutral'}>
      {hasError ? 'error' : 'ok'}
    </DotPill>
  );
}

const levelTone: Record<LogLevel, string> = {
  fatal: 'border border-[#d13a6b]/40 bg-[#d13a6b]/20 text-[#d13a6b]',
  error: 'border border-[#f25a72]/35 bg-[#f25a72]/15 text-[#f25a72]',
  warn: 'border border-[#ffc2cd]/35 bg-[#ffc2cd]/15 text-amber-700 dark:text-[#ffc2cd]',
  log: 'bg-secondary text-foreground/80',
  debug: 'bg-secondary/60 text-muted-foreground',
  verbose: 'bg-secondary/40 text-muted-foreground/70',
};

export function LogLevelBadge({ level }: { level: LogLevel | null }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 w-14 items-center justify-center rounded font-mono text-[9px] font-bold tracking-wider uppercase',
        level ? levelTone[level] : 'bg-secondary text-muted-foreground',
      )}
    >
      {level ?? '–'}
    </span>
  );
}

export function SourceBadge({ source }: { source: 'request' | 'job' }) {
  return (
    <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
      {source}
    </span>
  );
}

/** Grey rounded tag, as in the applications table. */
export function TagChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center rounded-md border bg-secondary px-2 text-xs font-medium">
      {children}
    </span>
  );
}
