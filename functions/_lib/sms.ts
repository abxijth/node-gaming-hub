import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from './types';

type SmsMethod = 'pay_at_venue' | 'upi';

// These exact strings must be registered as separate DLT/MSG91 flows before enabling SMS.
// VAR1 is the only substitution, so the receipt never accidentally claims a pending booking is confirmed.
export const SMS_TEMPLATES: Record<SmsMethod, string> = {
  pay_at_venue: 'Node Gaming Hub: Request ##VAR1## held temporarily. Await confirmation; pay at venue on arrival. Check status: nodegaminghub.com/booking/success',
  upi: 'Node Gaming Hub: Request ##VAR1## held temporarily. Pay on booking page and submit UTR. Confirmed after verification: nodegaminghub.com/booking/success',
};

export function smsConfiguration(env: Env): { key: string; sender: string; flows: Record<SmsMethod, string> } | null {
  if (env.SMS_ENABLED !== 'true') return null;
  const key = env.MSG91_AUTH_KEY?.trim();
  const sender = env.MSG91_SENDER_ID?.trim();
  const venue = env.MSG91_FLOW_PAY_AT_VENUE?.trim();
  const upi = env.MSG91_FLOW_UPI?.trim();
  if (!key || !sender || !venue || !upi) return null;
  return { key, sender, flows: { pay_at_venue: venue, upi } };
}

export async function dispatchBookingSms(supabase: SupabaseClient, env: Env, bookingId: string): Promise<void> {
  const config = smsConfiguration(env);
  if (!config) return; // Safe default: no network traffic or billing without explicit activation.
  // Atomic claim prevents repeat sends when the booking POST is retried with the same idempotency key.
  const { data: job, error: claimError } = await supabase.from('booking_sms_notifications')
    .update({ status: 'sending', attempted_at: new Date().toISOString() })
    .eq('booking_id', bookingId).eq('status', 'queued')
    .select('booking_id,phone,payment_method')
    .maybeSingle();
  if (claimError) throw claimError;
  if (!job) return; // No opt-in, or this booking was already attempted.

  let failureCode = 'PROVIDER_ERROR';
  let messageId: string | null = null;
  try {
    const { data: booking, error: bookingError } = await supabase.from('bookings')
      .select('reference,status,expires_at,starts_at').eq('id', bookingId).single();
    if (bookingError) throw bookingError;
    if (booking.status !== 'pending' || !booking.expires_at ||
        Date.parse(booking.expires_at) <= Date.now() || Date.parse(booking.starts_at) <= Date.now()) {
      failureCode = 'BOOKING_NO_LONGER_HELD';
    } else {
      const method = job.payment_method as SmsMethod;
      const response = await fetch('https://api.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: { authkey: config.key, 'content-type': 'application/json' },
        body: JSON.stringify({
          flow_id: config.flows[method],
          sender: config.sender,
          recipients: [{ mobiles: `91${job.phone}`, VAR1: booking.reference }],
        }),
        signal: AbortSignal.timeout(8000),
      });
      const result = await response.json() as { type?: string; message?: string };
      if (response.ok && result.type === 'success' && typeof result.message === 'string') {
        messageId = result.message.slice(0, 120);
      } else {
        failureCode = 'PROVIDER_REJECTED';
      }
    }
  } catch {
    // Timeout/network errors have ambiguous delivery. Never auto-retry: that could
    // send a duplicate SMS or charge twice. Staff can reconcile in MSG91 first.
    failureCode = 'DELIVERY_UNKNOWN';
  }
  const { error: updateError } = await supabase.from('booking_sms_notifications').update(
    messageId
      ? { status: 'accepted', provider_message_id: messageId, accepted_at: new Date().toISOString() }
      : { status: 'failed', failure_code: failureCode },
  ).eq('booking_id', bookingId).eq('status', 'sending');
  if (updateError) throw updateError;
  if (!messageId) console.error('Booking SMS not accepted:', failureCode, bookingId);
}
