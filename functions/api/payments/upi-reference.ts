import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../../_lib/http';
import { phoneSchema, turnstileSchema } from '../../_lib/schemas';
import { enforceRateLimit, getServiceClient, verifyTurnstile } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

const schema = turnstileSchema.merge(
  z.object({
    reference: z.string().trim().regex(/^NGH-[A-Z0-9]{4,16}$/i, 'Invalid booking reference'),
    phone: phoneSchema,
    upi_reference: z
      .string()
      .trim()
      .min(4, 'Enter the UPI transaction reference (UTR)')
      .max(64)
      .regex(/^[A-Za-z0-9._/-]+$/, 'Transaction reference can contain letters, numbers, dots, dashes and slashes only'),
  }),
);

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const body = await readJsonBody(context.request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid payment details.');
    }
    const supabase = getServiceClient(context.env);
    const ip = await enforceRateLimit(supabase, context.request, 'upi-reference', 12, 600);
    await verifyTurnstile(context.env, context.request, parsed.data.turnstile_token, ip);

    const { data, error } = await supabase.rpc('submit_upi_payment_reference', {
      p_reference: parsed.data.reference,
      p_phone: parsed.data.phone,
      p_upi_reference: parsed.data.upi_reference,
    });
    if (error) throw error;
    return json({ booking: data });
  })(context);
};
