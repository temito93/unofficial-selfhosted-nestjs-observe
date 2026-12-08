import { createContext, use } from 'react';

export type TimezoneMode = 'local' | 'utc';

export interface TimezoneContextValue {
  state: {
    mode: TimezoneMode;
    /** Passed to Intl.DateTimeFormat: `'UTC'` in UTC mode, `undefined` in local mode. */
    timeZone: string | undefined;
    /** Short badge/suffix, e.g. `'UTC'` or `'UTC+4'`. */
    offsetLabel: string;
    /** Browser IANA zone name, e.g. `'Asia/Tbilisi'`. */
    localZone: string;
  };
  actions: {
    setMode: (mode: TimezoneMode) => void;
  };
}

export function detectLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatUtcOffset(timeZone?: string, now = new Date()): string {
  if (timeZone === 'UTC') return 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(now);
    const raw = parts.find((part) => part.type === 'timeZoneName')?.value;
    if (!raw || raw === 'GMT' || raw === 'UTC') return 'UTC+0';
    return raw.replace(/^GMT/, 'UTC');
  } catch {
    return 'Local';
  }
}

const defaultLocalZone = detectLocalTimeZone();

const DEFAULT_VALUE: TimezoneContextValue = {
  state: {
    mode: 'local',
    timeZone: undefined,
    offsetLabel: formatUtcOffset(undefined),
    localZone: defaultLocalZone,
  },
  actions: {
    setMode: () => {},
  },
};

export const TimezoneContext =
  createContext<TimezoneContextValue>(DEFAULT_VALUE);

export function useTimezone(): TimezoneContextValue {
  return use(TimezoneContext);
}
