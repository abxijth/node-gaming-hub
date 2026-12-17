import { z } from 'zod';
import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../_lib/http';
import { startsAtSchema } from '../_lib/schemas';
import { enforceRateLimit, getServiceClient } from '../_lib/server';
import type { Handler } from '../_lib/types';

const quoteSchema = z.object({
  zone_id: z.string().uuid(),
  duration_id: z.string().uuid(),
  players: z.number().int().min(1).max(100),
  starts_at: startsAtSchema,
});

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const body = await readJsonBody(context.request);
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    const supabase = getServiceClient(context.env);
    await enforceRateLimit(supabase, context.request, 'quote', 240, 60);

    const { data, error } = await supabase.rpc('get_booking_quote', {
      p_zone_id: parsed.data.zone_id,
      p_duration_id: parsed.data.duration_id,
      p_players: parsed.data.players,
      p_starts_at: parsed.data.starts_at,
    });
    if (error) throw error;
    return json({ quote: data });
  })(context);
};
