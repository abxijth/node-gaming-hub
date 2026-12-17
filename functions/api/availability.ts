import { ApiError, json, readJsonBody, withHandler, methodNotAllowed } from '../_lib/http';
import { availabilitySchema } from '../_lib/schemas';
import { enforceRateLimit, getServiceClient } from '../_lib/server';
import type { Handler } from '../_lib/types';

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'POST') return methodNotAllowed();
  return withHandler(async () => {
    const body = await readJsonBody(context.request);
    const parsed = availabilitySchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'INVALID_INPUT', parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    const supabase = getServiceClient(context.env);
    await enforceRateLimit(supabase, context.request, 'availability', 180, 60);

    const { data, error } = await supabase.rpc('public_get_availability', {
      p_zone_id: parsed.data.zone_id,
      p_date: parsed.data.date,
      p_duration_minutes: parsed.data.duration_minutes,
      p_players: parsed.data.players,
      p_ignore_horizon: false,
    });
    if (error) throw error;
    return json({ availability: data });
  })(context);
};
