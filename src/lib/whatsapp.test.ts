import { describe, expect, it } from 'vitest';
import type { Booking, Membership, SettingsMap } from './types';
import {
  bookingCancelledMessage,
  bookingConfirmedMessage,
  buildCustomerWhatsAppLink,
  buildWhatsAppUrl,
  membershipActivatedMessage,
  membershipRenewedMessage,
  toWhatsAppNumber,
} from './whatsapp';

const settings: SettingsMap = {
  business_name: 'Node Gaming Hub',
  address: 'MG Road, Bengaluru',
};

const baseBooking = {
  reference: 'NGH-ABC12345',
  customer_name: 'Asha',
  starts_at: '2026-12-21T12:00:00Z',
  total_paise: 9000,
  players: 1,
  cancelled_reason: 'Customer requested',
  zone: { name: 'PC Arena' },
} as Booking;

const baseMembership = {
  member_code: 'NGH-ABC123',
  balance_minutes: 3000,
  expires_at: '2027-01-20T12:00:00Z',
  customer: { name: 'Asha' },
  plan: { name: 'Pro' },
} as Membership;

describe('WhatsApp helpers', () => {
  it('normalises numbers to wa.me digits', () => {
    expect(toWhatsAppNumber('9876543210')).toBe('919876543210');
    expect(toWhatsAppNumber('+91 98765 43210')).toBe('919876543210');
    expect(toWhatsAppNumber('09876543210')).toBe('919876543210');
    expect(toWhatsAppNumber('')).toBeNull();
    expect(toWhatsAppNumber(null)).toBeNull();
    expect(toWhatsAppNumber('12345')).toBeNull();
  });

  it('builds encoded WhatsApp links', () => {
    expect(buildWhatsAppUrl('9876543210', 'Hello there')).toBe(
      'https://wa.me/919876543210?text=Hello%20there',
    );
    expect(buildWhatsAppUrl('bad', 'Hello')).toBeNull();
    expect(buildCustomerWhatsAppLink('9876543210', 'Hi')).toBe('https://wa.me/919876543210?text=Hi');
  });

  it('builds booking and membership messages with IST times and amounts', () => {
    const confirmed = bookingConfirmedMessage(baseBooking, settings);
    expect(confirmed).toContain('NGH-ABC12345');
    expect(confirmed).toContain('PC Arena');
    expect(confirmed).toContain('Mon, 21 Dec 2026 at 5:30 PM');
    expect(confirmed).toContain('₹90');
    expect(confirmed).toContain('MG Road, Bengaluru');

    const cancelled = bookingCancelledMessage(baseBooking, settings);
    expect(cancelled).toContain('cancelled');
    expect(cancelled).toContain('Customer requested');

    const activated = membershipActivatedMessage(baseMembership, settings);
    expect(activated).toContain('NGH-ABC123');
    expect(activated).toContain('50 gaming hours');
    expect(activated).toContain('20 Jan 2027');

    const renewed = membershipRenewedMessage(baseMembership, settings);
    expect(renewed).toContain('renewed');
    expect(renewed).toContain('50 gaming hours');
  });

  it('does not imply that confirming an unpaid booking verifies payment', () => {
    expect(bookingConfirmedMessage({
      ...baseBooking, payment_method: 'pay_at_venue', payment_status: 'unpaid',
    }, settings)).toContain('Pay at the venue on arrival.');
    const upi = bookingConfirmedMessage({
      ...baseBooking, payment_method: 'upi', payment_status: 'pending_verification',
    }, settings);
    expect(upi).toContain('UPI payment has not been verified');
    expect(upi).toContain('NGH-ABC12345');
    const paidUpi = bookingConfirmedMessage({
      ...baseBooking, payment_method: 'upi', payment_status: 'paid',
    }, settings);
    expect(paidUpi).not.toContain('not been verified');
    expect(bookingConfirmedMessage({
      ...baseBooking, payment_method: 'pay_at_venue', payment_status: 'paid',
    }, settings)).not.toContain('Pay at the venue on arrival.');
  });
});
