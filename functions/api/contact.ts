import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../_lib/http';
import { nameSchema, optionalEmail, phoneSchema, turnstileSchema } from '../_lib/schemas';
import { enforceRateLimit, getServiceClient, verifyTurnstile } from '../_lib/server';
import type { Handler } from '../_lib/types';

const schema = turnstileSchema
  .merge(
    z.object({
      name: nameSchema,
      phone: z.union([phoneSchema, z.literal('')]).optional(),
      email: optionalEmail,
      subject: z.string().trim().max(160).optional().or(z.literal('')),
      message: z.string().trim().min(5, 'Please enter a message').max(2000),
    }),
  )
  .refine((value) => Boolean(value.phone) || Boolean(value.email), {
    message: 'Please provide a mobile number or email address so we can reply.',
    path: ['phone'],
  });

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const body = await readJsonBody(context.request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    const supabase = getServiceClient(context.env);
    const ip = await enforceRateLimit(supabase, context.request, 'contact', 8, 600);
    await verifyTurnstile(context.env, context.request, parsed.data.turnstile_token, ip);

    const { data, error } = await supabase.rpc('submit_contact_message', {
      p_payload: {
        name: parsed.data.name,
        phone: parsed.data.phone || '',
        email: parsed.data.email ?? '',
        subject: parsed.data.subject || '',
        message: parsed.data.message,
      },
    });
    if (error) throw error;
    return json({ message: data }, 201);
  })(context);
};
