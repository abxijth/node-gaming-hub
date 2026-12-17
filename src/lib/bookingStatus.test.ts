import { describe, expect, it } from 'vitest';
import {
  ALLOWED_NEXT_STATUSES,
  BOOKING_STATUSES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
  STATUS_META,
  canTransition,
  isActiveBookingStatus,
  isUpcomingConfirmed,
} from './bookingStatus';

describe('booking status model', () => {
  it('exposes labels for every status', () => {
    expect(BOOKING_STATUSES).toHaveLength(7);
    for (const status of BOOKING_STATUSES) {
      expect(STATUS_META[status].label.length).toBeGreaterThan(0);
      expect(STATUS_META[status].tone.length).toBeGreaterThan(0);
    }
    expect(Object.keys(PAYMENT_STATUS_META).sort()).toEqual([
      'paid',
      'partial',
      'pending_verification',
      'refunded',
      'unpaid',
    ]);
    expect(PAYMENT_METHOD_LABELS.membership).toContain('Membership');
  });

  it('mirrors the server-side state machine', () => {
    expect(canTransition('pending', 'confirmed')).toBe(true);
    expect(canTransition('pending', 'cancelled')).toBe(true);
    expect(canTransition('pending', 'checked_in')).toBe(false);
    expect(canTransition('pending', 'completed')).toBe(false);
    expect(canTransition('confirmed', 'checked_in')).toBe(true);
    expect(canTransition('confirmed', 'completed')).toBe(true);
    expect(canTransition('confirmed', 'no_show')).toBe(true);
    expect(canTransition('confirmed', 'cancelled')).toBe(true);
    expect(canTransition('checked_in', 'completed')).toBe(true);
    expect(canTransition('checked_in', 'cancelled')).toBe(false);
    for (const terminal of ['completed', 'cancelled', 'expired', 'no_show'] as const) {
      expect(ALLOWED_NEXT_STATUSES[terminal]).toEqual([]);
    }
  });

  it('identifies active and upcoming bookings', () => {
    expect(isActiveBookingStatus('pending')).toBe(true);
    expect(isActiveBookingStatus('confirmed')).toBe(true);
    expect(isActiveBookingStatus('checked_in')).toBe(true);
    expect(isActiveBookingStatus('completed')).toBe(false);
    expect(isActiveBookingStatus('no_show')).toBe(false);
    const now = new Date('2026-12-21T12:00:00Z');
    expect(isUpcomingConfirmed({ status: 'confirmed', starts_at: '2026-12-21T13:00:00Z' }, now)).toBe(true);
    expect(isUpcomingConfirmed({ status: 'confirmed', starts_at: '2026-12-21T11:00:00Z' }, now)).toBe(false);
    expect(isUpcomingConfirmed({ status: 'pending', starts_at: '2026-12-21T13:00:00Z' }, now)).toBe(false);
  });
});
