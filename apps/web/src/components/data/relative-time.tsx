import { useTimezone } from '@/features/timezone/timezone-context';
import {
  formatDateTime,
  formatFullDateTime,
  formatRelative,
} from '@/lib/format';

export type RelativeTimeVariant = 'datetime' | 'full' | 'relative';

/**
 * Displays a timestamp formatted in the active timezone (Local or UTC):
 * - `datetime` (default): compact date + time for tables, with full timestamp & relative time on hover;
 * - `full`: full date, time, timezone offset, and relative time in parentheses for detail views;
 * - `relative`: relative time only, with full timestamp on hover.
 *
 * Raised above a `LinkRow`'s stretched link, which would otherwise swallow the hover.
 */
export function RelativeTime({
  iso,
  variant = 'datetime',
}: {
  iso: string;
  variant?: RelativeTimeVariant;
}) {
  const {
    state: { timeZone, offsetLabel },
  } = useTimezone();
  const full = formatFullDateTime(iso, undefined, timeZone);
  const relative = formatRelative(iso);

  if (variant === 'full') {
    return (
      <time dateTime={iso} title={iso} className="relative z-10 tabular-nums">
        {full} {offsetLabel}
        <span className="ml-1.5 font-normal text-muted-foreground">
          ({relative})
        </span>
      </time>
    );
  }

  if (variant === 'relative') {
    return (
      <time
        dateTime={iso}
        title={`${full} (${offsetLabel})`}
        className="relative z-10"
      >
        {relative}
      </time>
    );
  }

  return (
    <time
      dateTime={iso}
      title={`${full} (${offsetLabel}) · ${relative}`}
      className="relative z-10 tabular-nums"
    >
      {formatDateTime(iso, timeZone)}
    </time>
  );
}
