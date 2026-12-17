import { addDays, format, parseISO } from 'date-fns';
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz';

export const BUSINESS_TZ = import.meta.env.VITE_BUSINESS_TIMEZONE || 'Asia/Kolkata';

/** Today's date key (yyyy-MM-dd) in the business timezone. */
export function todayIstKey(now: Date = new Date()): string {
  return formatInTimeZone(now, BUSINESS_TZ, 'yyyy-MM-dd');
}

/** Current time in the business timezone as a Date whose local fields are IST. */
export function nowInIst(now: Date = new Date()): Date {
  return toZonedTime(now, BUSINESS_TZ);
}

export function formatIst(iso: string | Date, pattern: string): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return formatInTimeZone(date, BUSINESS_TZ, pattern);
}

export function formatIstTime(iso: string | Date): string {
  return formatIst(iso, 'h:mm a');
}

export function formatIstDate(iso: string | Date): string {
  return formatIst(iso, 'EEE, d MMM');
}

export function formatIstDateLong(iso: string | Date): string {
  return formatIst(iso, 'EEE, d MMM yyyy');
}

export function formatIstDateTime(iso: string | Date): string {
  return formatIst(iso, 'EEE, d MMM • h:mm a');
}

export function formatIstDateTimeFull(iso: string | Date): string {
  return formatIst(iso, 'd MMM yyyy, h:mm a');
}

export function formatIstRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const sameDay = formatInTimeZone(start, BUSINESS_TZ, 'yyyy-MM-dd') === formatInTimeZone(end, BUSINESS_TZ, 'yyyy-MM-dd');
  if (sameDay) return `${formatInTimeZone(start, BUSINESS_TZ, 'd MMM, h:mm a')} – ${formatInTimeZone(end, BUSINESS_TZ, 'h:mm a')}`;
  return `${formatInTimeZone(start, BUSINESS_TZ, 'd MMM, h:mm a')} – ${formatInTimeZone(end, BUSINESS_TZ, 'd MMM, h:mm a')}`;
}

/** Convert an IST date key + time (HH:mm) to a UTC ISO timestamp. */
export function istDateTimeToIso(dateKey: string, time: string): string {
  return fromZonedTime(`${dateKey}T${time}:00`, BUSINESS_TZ).toISOString();
}

/** ISO timestamp → IST date key. */
export function isoToIstDateKey(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return formatInTimeZone(date, BUSINESS_TZ, 'yyyy-MM-dd');
}

/** ISO timestamp → IST time value for <input type="time"> (HH:mm). */
export function isoToIstTimeInput(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return formatInTimeZone(date, BUSINESS_TZ, 'HH:mm');
}

/** ISO timestamp → value for <input type="datetime-local"> interpreted as IST. */
export function isoToIstDateTimeInput(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return formatInTimeZone(date, BUSINESS_TZ, "yyyy-MM-dd'T'HH:mm");
}

export function istDateTimeInputToIso(value: string): string {
  return fromZonedTime(`${value}:00`, BUSINESS_TZ).toISOString();
}

export function dateKeyToDisplay(dateKey: string): { weekday: string; day: string; month: string; full: string } {
  const date = parseISO(`${dateKey}T12:00:00`);
  return {
    weekday: format(date, 'EEE'),
    day: format(date, 'd'),
    month: format(date, 'MMM'),
    full: format(date, 'EEE, d MMM yyyy'),
  };
}

export function dateKeyToLong(dateKey: string): string {
  return format(parseISO(`${dateKey}T12:00:00`), 'EEEE, d MMMM yyyy');
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = parseISO(`${dateKey}T12:00:00`);
  return format(addDays(date, days), 'yyyy-MM-dd');
}

export function upcomingDateKeys(count: number, now: Date = new Date()): string[] {
  const today = todayIstKey(now);
  return Array.from({ length: count }, (_, index) => addDaysToDateKey(today, index));
}

export function dayOfWeekForDateKey(dateKey: string): number {
  return parseISO(`${dateKey}T12:00:00`).getDay();
}

export function minutesToTimeLabel(minutes: number): string {
  const normalised = minutes % 1440;
  const hours24 = Math.floor(normalised / 60);
  const mins = normalised % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export interface OpeningHour {
  day_of_week: number;
  is_closed: boolean;
  open_minute: number;
  close_minute: number;
}

export function getOpenStatus(
  openingHours: OpeningHour[],
  now: Date = new Date(),
): { open: boolean; label: string; detail: string } {
  const local = nowInIst(now);
  const day = local.getDay();
  const minutes = local.getHours() * 60 + local.getMinutes();
  const today = openingHours.find((row) => row.day_of_week === day);

  if (today && !today.is_closed && minutes >= today.open_minute && minutes < today.close_minute) {
    return {
      open: true,
      label: 'Open now',
      detail: `Closes at ${minutesToTimeLabel(today.close_minute)}`,
    };
  }

  if (today && !today.is_closed && minutes < today.open_minute) {
    return {
      open: false,
      label: 'Closed',
      detail: `Opens today at ${minutesToTimeLabel(today.open_minute)}`,
    };
  }

  for (let offset = 1; offset <= 7; offset += 1) {
    const nextDay = (day + offset) % 7;
    const next = openingHours.find((row) => row.day_of_week === nextDay);
    if (next && !next.is_closed) {
      const dayLabel = offset === 1 ? 'tomorrow' : format(addDays(local, offset), 'EEEE');
      return {
        open: false,
        label: 'Closed',
        detail: `Opens ${dayLabel} at ${minutesToTimeLabel(next.open_minute)}`,
      };
    }
  }

  return { open: false, label: 'Closed', detail: 'Opening hours coming soon' };
}

export function openingHoursSummary(openingHours: OpeningHour[]): { label: string; value: string }[] {
  if (!openingHours.length) return [];
  const group = (days: number[], label: string) => {
    const rows = days.map((d) => openingHours.find((row) => row.day_of_week === d)).filter(Boolean) as OpeningHour[];
    if (!rows.length) return null;
    if (rows.every((row) => row.is_closed)) return { label, value: 'Closed' };
    const openRows = rows.filter((row) => !row.is_closed);
    const sameWindow =
      openRows.length === rows.length &&
      openRows.every(
        (row) => row.open_minute === openRows[0].open_minute && row.close_minute === openRows[0].close_minute,
      );
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const value = sameWindow
      ? `${minutesToTimeLabel(openRows[0].open_minute)} – ${minutesToTimeLabel(openRows[0].close_minute)}`
      : rows
          .map((row) =>
            row.is_closed
              ? `${dayNames[row.day_of_week]} Closed`
              : `${dayNames[row.day_of_week]} ${minutesToTimeLabel(row.open_minute)}–${minutesToTimeLabel(row.close_minute)}`,
          )
          .join(', ');
    return { label, value };
  };
  return [
    group([1, 2, 3, 4, 5], 'Mon – Fri'),
    group([6], 'Saturday'),
    group([0], 'Sunday'),
  ].filter((item): item is { label: string; value: string } => Boolean(item));
}
