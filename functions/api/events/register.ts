import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../../_lib/http';
import { nameSchema, optionalEmail, phoneSchema, turnstileSchema } from '../../_lib/schemas';
import { enforceRateLimit, getServiceClient, verifyTurnstile } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

const schema = turnstileSchema.merge(
  z.object({
    event_id: z.string().uuid(),
    name: nameSchema,
    phone: phoneSchema,
    email: optionalEmail,
    notes: z.string().trim().max(500).optional().or(z.literal('')),
  }),
);

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const body = await readJsonBody(context.request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    const supabase = getServiceClient(context.env);
    const ip = await enforceRateLimit(supabase, context.request, 'event-register', 10, 600);
    await verifyTurnstile(context.env, context.request, parsed.data.turnstile_token, ip);

    const { data, error } = await supabase.rpc('register_for_event', {
      p_payload: {
        event_id: parsed.data.event_id,
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email ?? '',
        notes: parsed.data.notes || '',
      },
    });
    if (error) throw error;
    return json({ registration: data }, 201);
  })(context);
};
