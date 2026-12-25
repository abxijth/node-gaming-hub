import { supabase } from './supabase';

const FRIENDLY_ERRORS: Record<string, string> = {
  PRICE_CHANGED: 'The rate changed. Refresh the quote before recording a payment.',
  PAYMENT_NOT_CONFIRMED: 'Confirm that you received the payment before assigning a station.',
  CHECK_IN_WINDOW: 'Check in during the reserved session. Reschedule if the customer needs a different time.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  SLOT_UNAVAILABLE: 'That time slot is no longer available. Pick another time.',
  ZONE_NOT_FOUND: 'That zone could not be found.',
  DURATION_NOT_FOUND: 'That session length is not valid for this zone.',
  GAME_UNAVAILABLE: 'That game is no longer bookable on this setup.',
  INVALID_CONTROLLERS: 'That number of extra controllers is not available for this setup.',
  MEMBERSHIP_CONTROLLERS: 'Use a membership code for a solo session, or remove the code to book for two players.',
  PLAN_NOT_FOUND: 'That membership plan could not be found.',
  EVENT_NOT_FOUND: 'That event could not be found.',
  CUSTOMER_NOT_FOUND: 'That customer could not be found.',
  MEMBERSHIP_NOT_FOUND: 'That membership could not be found.',
  PAYMENT_NOT_FOUND: 'That payment could not be found.',
  BOOKING_NOT_FOUND: 'That booking could not be found.',
  INVALID_PLAYERS: 'The number of players is not valid for this zone.',
  INVALID_PHONE: 'Enter a valid 10-digit Indian mobile number.',
  INVALID_INPUT: 'Some of the details entered are invalid.',
  INVALID_BALANCE: 'That adjustment would make the balance negative.',
  OUTSIDE_OPENING_HOURS: 'That time is outside opening hours.',
  VENUE_CLOSED: 'The venue is closed during the selected time.',
  INVALID_SLOT: 'Pick a valid future time within opening hours.',
  MEMBERSHIP_INVALID: 'Membership code or registered mobile number is incorrect.',
  MEMBERSHIP_EXPIRED: 'This membership has expired.',
  MEMBERSHIP_INSUFFICIENT_BALANCE: 'This membership does not have enough minutes for this session.',
  INVALID_STATE: 'This action is not allowed in the current state.',
  INVALID_TRANSITION: 'That status change is not allowed.',
  PAYMENT_NOT_REQUIRED: 'No payment is due for this booking.',
  PAYMENT_ALREADY_SUBMITTED: 'A payment is already awaiting verification.',
  INVALID_PAYMENT: 'The payment details are invalid or the payment is in a different state.',
  REGISTRATION_CLOSED: 'Registration for this event is closed.',
  EVENT_FULL: 'This event is full.',
  ALREADY_REGISTERED: 'This mobile number is already registered for this event.',
};

/** Convert a Supabase/Postgres error to a readable message. */
export function friendlyError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback;
  const raw =
    typeof error === 'string'
      ? error
      : typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : '';
  const code = typeof error === 'object' ? (error as { code?: string }).code : undefined;
  for (const [key, message] of Object.entries(FRIENDLY_ERRORS)) {
    if (raw.includes(key)) return message;
  }
  if (code === '23505') return 'A record with those unique details already exists.';
  if (code === '23503') return 'This record is linked to other data and cannot be changed that way.';
  if (code === '23514') return 'One of the values is outside the allowed range.';
  if (code === '42501' || /row-level security|permission denied/i.test(raw)) {
    return 'You do not have permission to perform this action.';
  }
  if (/duplicate key/i.test(raw)) return 'A record with those unique details already exists.';
  if (/Failed to fetch|NetworkError/i.test(raw)) return 'Could not reach the server. Check your connection and try again.';
  return raw || fallback;
}

/** Call a security-definer admin RPC. Throws an Error with a friendly message. */
export async function rpc<T = unknown>(name: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, params ?? {});
  if (error) throw new Error(friendlyError(error));
  return data as T;
}

/** Convert an IST datetime-local input value into an ISO UTC timestamp. */
export function istInputToIso(value: string): string {
  if (!value) return '';
  const date = new Date(`${value.length === 16 ? `${value}:00` : value}+05:30`);
  return date.toISOString();
}

/** ISO timestamp to an IST datetime-local input value (yyyy-MM-ddTHH:mm). */
export function isoToIstInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const shifted = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 16);
}

export function isoToDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const shifted = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function dateInputToIso(value: string, endOfDay = false): string {
  if (!value) return '';
  return new Date(`${value}T${endOfDay ? '23:59:59' : '00:00:00'}+05:30`).toISOString();
}

/** Today's date in IST as yyyy-MM-dd. */
export function todayIst(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
