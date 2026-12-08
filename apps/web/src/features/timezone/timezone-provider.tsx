import { useMemo, useState, type ReactNode } from 'react';
import {
  detectLocalTimeZone,
  formatUtcOffset,
  TimezoneContext,
  type TimezoneContextValue,
  type TimezoneMode,
} from './timezone-context';

const STORAGE_KEY = 'observe-timezone';

function readStoredMode(): TimezoneMode {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'local' || value === 'utc') return value;
  } catch {
    // Storage can be unavailable (private mode, blocked site data).
  }
  return 'local';
}

/** Owns the display timezone preference (Local vs UTC); read through `useTimezone()`. */
export function TimezoneProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<TimezoneMode>(readStoredMode);

  const value = useMemo<TimezoneContextValue>(() => {
    const localZone = detectLocalTimeZone();
    const timeZone = mode === 'utc' ? 'UTC' : undefined;
    return {
      state: {
        mode,
        timeZone,
        offsetLabel: formatUtcOffset(timeZone),
        localZone,
      },
      actions: {
        setMode: (next) => {
          setModeState(next);
          try {
            localStorage.setItem(STORAGE_KEY, next);
          } catch {
            // Ignore: the choice just won't persist.
          }
        },
      },
    };
  }, [mode]);

  return <TimezoneContext value={value}>{children}</TimezoneContext>;
}
