import { ScopedLink } from '@/components/scoped-link';
import type { LogLevel } from '@/lib/api/generated/api';
import { cn } from '@/lib/utils';
import { GlobeIcon } from 'lucide-react';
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

/** Resolves application IDs to unique sorted display names. */
export function resolveApplicationNames(
  ids: readonly string[],
  names: ReadonlyMap<string, string>,
): string[] {
  return [
    ...new Set(
      ids
        .map((id) => names.get(id) ?? id)
        .filter((value) => value.trim().length > 0),
    ),
  ].toSorted((a, b) => a.localeCompare(b));
}

/** Monospace pill identifying the originating microservice / application. */
export function ApplicationBadge({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      title={name}
      className={cn(
        'inline-flex h-5.5 max-w-[160px] shrink-0 items-center truncate rounded-md border border-border/80 bg-secondary/70 px-2 font-mono text-[11px] font-medium whitespace-nowrap text-foreground/85',
        className,
      )}
    >
      {name}
    </span>
  );
}

/** Renders up to two service badges plus a `+N` overflow badge with full tooltip. */
export function ApplicationBadgeList({
  ids,
  names,
  fallback = '–',
}: {
  ids: readonly string[];
  names: ReadonlyMap<string, string>;
  fallback?: string;
}) {
  const resolved = resolveApplicationNames(ids, names);
  if (resolved.length === 0) {
    return <span className="text-muted-foreground">{fallback}</span>;
  }
  const visible = resolved.slice(0, 2);
  const overflow = resolved.length - visible.length;
  return (
    <span
      className="inline-flex flex-wrap items-center gap-1"
      title={resolved.join(', ')}
    >
      {visible.map((name) => (
        <ApplicationBadge key={name} name={name} />
      ))}
      {overflow > 0 ? (
        <span className="inline-flex h-5.5 shrink-0 items-center rounded-md border border-border/70 bg-secondary/40 px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
          +{overflow}
        </span>
      ) : null}
    </span>
  );
}

/** Compact pill showing which frontend Browser app and route triggered a backend call. */
export function FrontendOriginBadge({
  appName,
  route,
  to,
  className,
}: {
  appName: string;
  route: string;
  to?: string;
  className?: string;
}) {
  const label = `${appName} · ${route}`;
  const badgeClass = cn(
    'inline-flex h-5.5 max-w-[220px] min-w-0 items-center gap-1.5 rounded-md border border-border/80 bg-secondary/55 px-2 font-mono text-[11px] font-medium text-muted-foreground',
    to &&
      'relative z-10 transition-colors hover:border-[#ea2845]/45 hover:text-foreground',
    className,
  );
  const content = (
    <>
      <GlobeIcon className="size-3 shrink-0 opacity-75" aria-hidden />
      <span className="truncate">{label}</span>
    </>
  );
  if (to) {
    return (
      <ScopedLink
        to={to}
        title={`Triggered from ${appName} (${route})`}
        className={badgeClass}
        onClick={(event) => event.stopPropagation()}
      >
        {content}
      </ScopedLink>
    );
  }
  return (
    <span title={`Triggered from ${appName} (${route})`} className={badgeClass}>
      {content}
    </span>
  );
}
