import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  dateKeyToDisplay,
  dateKeyToLong,
  dayOfWeekForDateKey,
  formatIstRange,
  formatIstTime,
  getOpenStatus,
  isoToIstDateKey,
  isoToIstDateTimeInput,
  isoToIstTimeInput,
  istDateTimeInputToIso,
  istDateTimeToIso,
  minutesToTimeLabel,
  openingHoursSummary,
  todayIstKey,
  upcomingDateKeys,
  type OpeningHour,
} from './time';

const HOURS: OpeningHour[] = [
  { day_of_week: 0, is_closed: false, open_minute: 660, close_minute: 1440 },
  { day_of_week: 1, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 2, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 3, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 4, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 5, is_closed: false, open_minute: 1020, close_minute: 1440 },
  { day_of_week: 6, is_closed: false, open_minute: 660, close_minute: 1440 },
];

describe('IST time helpers', () => {
  it('rolls over the date in Asia/Kolkata', () => {
    expect(todayIstKey(new Date('2026-12-21T18:45:00Z'))).toBe('2026-12-22');
    expect(todayIstKey(new Date('2026-12-21T18:15:00Z'))).toBe('2026-12-21');
  });

  it('formats and converts between IST and UTC', () => {
    expect(istDateTimeToIso('2026-12-21', '17:30')).toBe('2026-12-21T12:00:00.000Z');
    expect(isoToIstDateKey('2026-12-21T12:00:00Z')).toBe('2026-12-21');
    expect(isoToIstTimeInput('2026-12-21T12:00:00Z')).toBe('17:30');
    expect(isoToIstDateTimeInput('2026-12-21T12:00:00Z')).toBe('2026-12-21T17:30');
    expect(istDateTimeInputToIso('2026-12-21T17:30')).toBe('2026-12-21T12:00:00.000Z');
    expect(formatIstTime('2026-12-21T12:00:00Z')).toBe('5:30 PM');
    expect(formatIstRange('2026-12-21T12:00:00Z', '2026-12-21T13:00:00Z')).toContain('5:30 PM');
    expect(formatIstRange('2026-12-21T18:00:00Z', '2026-12-21T19:00:00Z')).toContain('–');
  });

  it('formats minute-of-day labels', () => {
    expect(minutesToTimeLabel(0)).toBe('12:00 AM');
    expect(minutesToTimeLabel(660)).toBe('11:00 AM');
    expect(minutesToTimeLabel(1020)).toBe('5:00 PM');
    expect(minutesToTimeLabel(1110)).toBe('6:30 PM');
    expect(minutesToTimeLabel(1440)).toBe('12:00 AM');
  });

  it('handles date keys across days and DST-free IST', () => {
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(upcomingDateKeys(3, new Date('2026-12-21T18:45:00Z'))).toEqual(['2026-12-22', '2026-12-23', '2026-12-24']);
    expect(dateKeyToDisplay('2026-12-21')).toMatchObject({ weekday: 'Mon', day: '21', month: 'Dec' });
    expect(dateKeyToLong('2026-12-21')).toBe('Monday, 21 December 2026');
    expect(dayOfWeekForDateKey('2026-12-21')).toBe(1);
  });

  it('computes open status across the day and week', () => {
    const open = getOpenStatus(HOURS, new Date('2026-12-21T12:30:00Z')); // Monday 18:00 IST
    expect(open.open).toBe(true);
    expect(open.label).toBe('Open now');
    expect(open.detail).toBe('Closes at 12:00 AM');

    const beforeOpen = getOpenStatus(HOURS, new Date('2026-12-21T04:30:00Z')); // Monday 10:00 IST
    expect(beforeOpen).toMatchObject({ open: false, label: 'Closed', detail: 'Opens today at 5:00 PM' });

    const afterClose = getOpenStatus(HOURS, new Date('2026-12-21T18:45:00Z')); // Tuesday 00:15 IST
    expect(afterClose.open).toBe(false);
    expect(afterClose.detail).toBe('Opens today at 5:00 PM');

    const closedMonday = HOURS.map((row) => (row.day_of_week === 1 ? { ...row, is_closed: true } : row));
    const closedDay = getOpenStatus(closedMonday, new Date('2026-12-21T04:30:00Z'));
    expect(closedDay.open).toBe(false);
    expect(closedDay.detail).toBe('Opens tomorrow at 5:00 PM');
  });

  it('summarises opening hours by weekday group', () => {
    const summary = openingHoursSummary(HOURS);
    expect(summary).toEqual([
      { label: 'Mon – Fri', value: '5:00 PM – 12:00 AM' },
      { label: 'Saturday', value: '11:00 AM – 12:00 AM' },
      { label: 'Sunday', value: '11:00 AM – 12:00 AM' },
    ]);
    expect(openingHoursSummary([])).toEqual([]);
    const varied = HOURS.map((row) => (row.day_of_week === 3 ? { ...row, is_closed: true } : row));
    expect(openingHoursSummary(varied)[0].value).toContain('Wed');
  });
});
