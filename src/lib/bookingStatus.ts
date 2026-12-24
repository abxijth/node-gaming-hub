import type { Booking, BookingStatus, PaymentStatus } from './types';

export const BOOKING_STATUSES: BookingStatus[] = [
  'pending',
  'confirmed',
  'checked_in',
  'completed',
  'cancelled',
  'expired',
  'no_show',
];

export const STATUS_META: Record<BookingStatus, { label: string; tone: string; description: string }> = {
  pending: {
    label: 'Pending',
    tone: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    description: 'Awaiting staff confirmation (held until expiry).',
  },
  confirmed: {
    label: 'Confirmed',
    tone: 'bg-accent text-accent-foreground border-primary/40',
    description: 'Reservation confirmed and equipment held.',
  },
  checked_in: {
    label: 'Checked in',
    tone: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    description: 'Customer has arrived and the session is underway.',
  },
  completed: {
    label: 'Completed',
    tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    description: 'Session finished.',
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    description: 'Booking was cancelled and equipment released.',
  },
  expired: {
    label: 'Expired',
    tone: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
    description: 'Pending hold expired before confirmation.',
  },
  no_show: {
    label: 'No-show',
    tone: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    description: 'Customer did not arrive.',
  },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: string }> = {
  unpaid: { label: 'Unpaid', tone: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  pending_verification: { label: 'Verify payment', tone: 'bg-orange-500/15 text-orange-300 border-orange-500/30' },
  partial: { label: 'Part paid', tone: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  paid: { label: 'Paid', tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  refunded: { label: 'Refunded', tone: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30' },
};

/**
 * Mirrors the server-side state machine in admin_update_booking_status().
 * Used only for rendering available actions; the database enforces the rules.
 */
export const ALLOWED_NEXT_STATUSES: Record<BookingStatus, BookingStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['checked_in', 'completed', 'cancelled', 'no_show'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
  expired: [],
  no_show: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return ALLOWED_NEXT_STATUSES[from].includes(to);
}

export function isActiveBookingStatus(status: BookingStatus): boolean {
  return status === 'pending' || status === 'confirmed' || status === 'checked_in';
}

export function isUpcomingConfirmed(booking: Pick<Booking, 'status' | 'starts_at'>, now: Date = new Date()): boolean {
  return booking.status === 'confirmed' && new Date(booking.starts_at).getTime() > now.getTime();
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pay_at_venue: 'Pay at venue',
  upi: 'UPI (manual verification)',
  cash: 'Cash',
  card: 'Card',
  membership: 'Membership hours',
  other: 'Other',
};
