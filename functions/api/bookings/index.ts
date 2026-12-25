import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../../_lib/http';
import {
  nameSchema,
  optionalEmail,
  phoneSchema,
  startsAtSchema,
  turnstileSchema,
} from '../../_lib/schemas';
import { enforceRateLimit, getServiceClient, verifyTurnstile } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

const createBookingSchema = turnstileSchema.merge(
  z.object({
    zone_id: z.string().uuid(),
    duration_id: z.string().uuid(),
    players: z.number().int().min(1).max(100),
    starts_at: startsAtSchema,
    game_id: z.string().uuid().nullish(),
    extra_controllers: z.number().int().min(0).max(12).default(0),
    expected_total_paise: z.number().int().nonnegative().optional(),
    name: nameSchema,
    phone: phoneSchema,
    email: optionalEmail,
    payment_method: z.enum(['pay_at_venue', 'upi']),
    membership_code: z.string().trim().max(30).optional().or(z.literal('')),
    customer_notes: z.string().trim().max(1000).optional().or(z.literal('')),
    idempotency_key: z.string().trim().min(8).max(100),
    upi_reference: z.string().trim().max(64).optional().or(z.literal('')),
  }),
);

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const body = await readJsonBody(context.request);
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ApiError(400, 'INVALID_INPUT', issue?.message ?? 'Please check the booking details.');
    }
    const input = parsed.data;
    const supabase = getServiceClient(context.env);

    const ip = await enforceRateLimit(supabase, context.request, 'booking-ip', 12, 600);
    await enforceRateLimit(supabase, context.request, `booking-phone:${input.phone}`, 6, 600);
    await verifyTurnstile(context.env, context.request, input.turnstile_token, ip);

    const { data, error } = await supabase.rpc('create_online_booking', {
      p_payload: {
        zone_id: input.zone_id,
        duration_id: input.duration_id,
        players: input.players,
        starts_at: input.starts_at,
        game_id: input.game_id ?? null,
        extra_controllers: input.extra_controllers,
        expected_total_paise: input.expected_total_paise,
        name: input.name,
        phone: input.phone,
        email: input.email ?? '',
        payment_method: input.payment_method,
        membership_code: input.membership_code || '',
        customer_notes: input.customer_notes || '',
        idempotency_key: input.idempotency_key,
        upi_reference: input.upi_reference || '',
      },
    });
    if (error) throw error;
    return json({ booking: data }, 201);
  })(context);
};
