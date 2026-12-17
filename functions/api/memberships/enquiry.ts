import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../../_lib/http';
import { nameSchema, phoneSchema, turnstileSchema } from '../../_lib/schemas';
import { enforceRateLimit, getServiceClient, verifyTurnstile } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

const schema = turnstileSchema.merge(
  z.object({
    plan_id: z.string().uuid().optional().nullable().or(z.literal('')),
    name: nameSchema,
    phone: phoneSchema,
    message: z.string().trim().max(1000).optional().or(z.literal('')),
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
    const ip = await enforceRateLimit(supabase, context.request, 'membership-enquiry', 10, 600);
    await verifyTurnstile(context.env, context.request, parsed.data.turnstile_token, ip);

    const { data, error } = await supabase.rpc('submit_membership_enquiry', {
      p_payload: {
        plan_id: parsed.data.plan_id || null,
        name: parsed.data.name,
        phone: parsed.data.phone,
        message: parsed.data.message || '',
      },
    });
    if (error) throw error;
    return json({ enquiry: data }, 201);
  })(context);
};
