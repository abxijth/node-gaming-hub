import { BUSINESS_TZ } from './time';
import { formatInTimeZone } from 'date-fns-tz';
import { formatPaise, normalisePhone } from './utils';
import type { Booking, Membership, SettingsMap } from './types';
import { getSettingString } from './content';

/** Convert a raw phone value to wa.me digits (India country code by default). */
export function toWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) digits = `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) {
    const local = digits.slice(1);
    return /^[6-9]/.test(local) ? `91${local}` : null;
  }
  return null;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string | null {
  const number = toWhatsAppNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

function bookingTime(booking: Booking): string {
  return formatInTimeZone(new Date(booking.starts_at), BUSINESS_TZ, "EEE, d MMM yyyy 'at' h:mm a");
}

function businessName(settings: SettingsMap): string {
  return getSettingString(settings, 'business_name', 'Node Gaming Hub');
}

export function bookingConfirmedMessage(booking: Booking, settings: SettingsMap): string {
  const amount = booking.total_paise > 0 ? ` Total: ${formatPaise(booking.total_paise)}.` : '';
  const location = getSettingString(settings, 'address');
  const payment = booking.payment_method === 'pay_at_venue' && booking.payment_status !== 'paid'
    ? ' Pay at the venue on arrival.'
    : booking.payment_method === 'upi' && booking.payment_status !== 'paid'
      ? ' UPI payment has not been verified; please submit your UTR on the booking page if you have paid.'
      : '';
  return `Hi ${booking.customer_name}, your ${businessName(settings)} booking is confirmed! Ref ${booking.reference}: ${booking.zone?.name ?? 'Gaming session'} for ${booking.players} player${booking.players > 1 ? 's' : ''} on ${bookingTime(booking)}.${amount}${payment}${location ? ` Address: ${location}.` : ''} See you there!`;
}

export function bookingCancelledMessage(booking: Booking, settings: SettingsMap): string {
  const reason = booking.cancelled_reason ? ` Reason: ${booking.cancelled_reason}.` : '';
  return `Hi ${booking.customer_name}, your ${businessName(settings)} booking ${booking.reference} on ${bookingTime(booking)} has been cancelled.${reason} Contact us if you would like to rebook.`;
}

export function bookingRescheduledMessage(booking: Booking, settings: SettingsMap): string {
  return `Hi ${booking.customer_name}, your ${businessName(settings)} booking ${booking.reference} has been moved to ${bookingTime(booking)} (${booking.zone?.name ?? 'session'}, ${booking.players} player${booking.players > 1 ? 's' : ''}). Total: ${formatPaise(booking.total_paise)}. See you then!`;
}

export function membershipActivatedMessage(membership: Membership, settings: SettingsMap): string {
  const expiry = formatInTimeZone(new Date(membership.expires_at), BUSINESS_TZ, 'd MMM yyyy');
  const hours = (membership.balance_minutes / 60).toFixed(membership.balance_minutes % 60 === 0 ? 0 : 1);
  return `Hi ${membership.customer.name}, your ${businessName(settings)} ${membership.plan.name} membership is active! Member code: ${membership.member_code}. Balance: ${hours} gaming hours. Valid until ${expiry}. Use your member code with this mobile number when booking.`;
}

export function membershipRenewedMessage(membership: Membership, settings: SettingsMap): string {
  const expiry = formatInTimeZone(new Date(membership.expires_at), BUSINESS_TZ, 'd MMM yyyy');
  const hours = (membership.balance_minutes / 60).toFixed(membership.balance_minutes % 60 === 0 ? 0 : 1);
  return `Hi ${membership.customer.name}, your ${businessName(settings)} ${membership.plan.name} membership has been renewed. Balance: ${hours} gaming hours. New validity: until ${expiry}. Member code: ${membership.member_code}.`;
}

export function membershipExpiringMessage(membership: Membership, settings: SettingsMap): string {
  const expiry = formatInTimeZone(new Date(membership.expires_at), BUSINESS_TZ, 'd MMM yyyy');
  const hours = (membership.balance_minutes / 60).toFixed(membership.balance_minutes % 60 === 0 ? 0 : 1);
  return `Hi ${membership.customer.name}, a reminder from ${businessName(settings)}: your ${membership.plan.name} membership (${membership.member_code}) expires on ${expiry}. You have ${hours} gaming hours remaining. Visit us before it expires or renew at the desk!`;
}

export function buildCustomerWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  const cleaned = normalisePhone(phone ?? '');
  if (cleaned.length === 10) return buildWhatsAppUrl(cleaned, message);
  return buildWhatsAppUrl(phone, message);
}
