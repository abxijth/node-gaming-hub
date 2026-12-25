import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../functions/_lib/types';
import { dispatchBookingSms, SMS_TEMPLATES } from '../../functions/_lib/sms';

const env: Env = {
  SUPABASE_URL: 'https://example.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'unused',
  SMS_ENABLED: 'true',
  MSG91_AUTH_KEY: 'private-test-key',
  MSG91_SENDER_ID: 'NGMHUB',
  MSG91_FLOW_PAY_AT_VENUE: 'VENUE_FLOW',
  MSG91_FLOW_UPI: 'UPI_FLOW',
};

function fakeDatabase(method: 'pay_at_venue' | 'upi') {
  const job = { booking_id: 'booking-id', phone: '9876543210', payment_method: method, status: 'queued' };
  const updates: Record<string, unknown>[] = [];
  const from = (table: string) => {
    if (table === 'bookings') {
      return {
        select: () => ({ eq: () => ({
          single: async () => ({ data: {
            reference: 'NGH-TEST01', status: 'pending',
            expires_at: new Date(Date.now() + 1800_000).toISOString(),
            starts_at: new Date(Date.now() + 86_400_000).toISOString(),
          }, error: null }),
        }) }),
      };
    }
    return {
      update: (value: Record<string, unknown>) => {
        updates.push(value);
        return {
          eq: () => ({
            eq: (_key: string, status: string) => ({
              select: () => ({ maybeSingle: async () => {
                if (status !== 'queued' || job.status !== 'queued') return { data: null, error: null };
                job.status = 'sending';
                return { data: job, error: null };
              } }),
            }),
            then: (resolve: (value: { error: null }) => void) => resolve({ error: null }),
          }),
        };
      },
    };
  };
  return { client: { from } as unknown as SupabaseClient, updates };
}

afterEach(() => vi.unstubAllGlobals());

describe('booking SMS dispatch', () => {
  it.each(['pay_at_venue', 'upi'] as const)('uses the %s flow without claiming confirmation', async (method) => {
    const { client, updates } = fakeDatabase(method);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ type: 'success', message: 'provider-id' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await dispatchBookingSms(client, env, 'booking-id');
    await dispatchBookingSms(client, env, 'booking-id');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.msg91.com/api/v5/flow/');
    expect((options.headers as Record<string, string>).authkey).toBe('private-test-key');
    const body = JSON.parse(options.body as string);
    expect(body).toEqual({
      flow_id: method === 'upi' ? 'UPI_FLOW' : 'VENUE_FLOW',
      sender: 'NGMHUB',
      recipients: [{ mobiles: '919876543210', VAR1: 'NGH-TEST01' }],
    });
    expect(SMS_TEMPLATES[method]).toContain('##VAR1##');
    expect(SMS_TEMPLATES[method]).not.toMatch(/booking confirmed/i);
    expect(updates).toContainEqual(expect.objectContaining({ status: 'accepted', provider_message_id: 'provider-id' }));
  });

  it('does not contact the provider until explicitly enabled with credentials', async () => {
    const { client, updates } = fakeDatabase('upi');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await dispatchBookingSms(client, { ...env, SMS_ENABLED: undefined }, 'booking-id');
    await dispatchBookingSms(client, { ...env, MSG91_AUTH_KEY: undefined }, 'booking-id');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('records a rejected provider response but never retries automatically', async () => {
    const { client, updates } = fakeDatabase('upi');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ type: 'error', message: 'invalid flow' }))));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await dispatchBookingSms(client, env, 'booking-id');
      expect(updates.at(-1)).toMatchObject({ status: 'failed', failure_code: 'PROVIDER_REJECTED' });
    } finally {
      log.mockRestore();
    }
  });
});
