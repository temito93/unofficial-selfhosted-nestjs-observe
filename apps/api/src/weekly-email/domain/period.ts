export interface ReportPeriod {
  key: string;
  from: string;
  to: string;
  previousFrom: string;
  timeZone: string;
  country: string;
}
const DAY = 86400000;
function parts(now: Date, timeZone: string) {
  const entries = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (name: string) =>
    Number(entries.find((p) => p.type === name)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}
function midnight(day: Date, timeZone: string): Date {
  const target = Date.UTC(
    day.getUTCFullYear(),
    day.getUTCMonth(),
    day.getUTCDate(),
  );
  let instant = target;
  for (let i = 0; i < 5; i++) {
    const p = parts(new Date(instant), timeZone);
    const local = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    const delta = target - local;
    if (delta === 0) return new Date(instant);
    instant += delta;
  }
  throw new Error('Cannot resolve the local reporting boundary');
}
/** The previous complete local week. A UTC tick only decides local eligibility. */
export function reportingPeriod(
  now: Date,
  timeZone: string,
  country: string,
  dueOnly: boolean,
): ReportPeriod | null {
  const p = parts(now, timeZone);
  const day = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const weekday = day.getUTCDay();
  const sinceMonday = (weekday + 6) % 7;
  if (dueOnly && sinceMonday === 0 && p.hour < 9) return null;
  const monday = new Date(day.getTime() - sinceMonday * DAY);
  const fromDay = new Date(monday.getTime() - 7 * DAY);
  return {
    key: fromDay.toISOString().slice(0, 10),
    from: midnight(fromDay, timeZone).toISOString(),
    to: midnight(monday, timeZone).toISOString(),
    previousFrom: midnight(
      new Date(fromDay.getTime() - 7 * DAY),
      timeZone,
    ).toISOString(),
    timeZone,
    country,
  };
}
