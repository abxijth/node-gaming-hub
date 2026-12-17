import { ApiError, json, methodNotAllowed, withHandler } from '../../_lib/http';
import { phoneSchema } from '../../_lib/schemas';
import { enforceRateLimit, getServiceClient } from '../../_lib/server';
import type { Handler } from '../../_lib/types';

export const onRequest: Handler = async (context) => {
  if (context.request.method !== 'GET') return methodNotAllowed();
  return withHandler(async () => {
    const rawRef = context.params.reference;
    const reference = (Array.isArray(rawRef) ? rawRef[0] : rawRef) ?? '';
    if (!/^NGH-[A-Z0-9]{4,16}$/i.test(reference)) {
      throw new ApiError(404, 'BOOKING_NOT_FOUND', 'We could not find a booking matching those details.');
    }
    const url = new URL(context.request.url);
    const parsedPhone = phoneSchema.safeParse(url.searchParams.get('phone') ?? '');
    if (!parsedPhone.success) {
      throw new ApiError(400, 'INVALID_PHONE', 'Enter the mobile number used for the booking.');
    }

    const supabase = getServiceClient(context.env);
    await enforceRateLimit(supabase, context.request, 'booking-lookup', 60, 600);

    const { data, error } = await supabase.rpc('get_customer_public_booking', {
      p_reference: reference,
      p_phone: parsedPhone.data,
    });
    if (error) throw error;
    return json({ booking: data });
  })(context);
};
