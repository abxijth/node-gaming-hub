import type { Handler, FunctionContext } from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Expected a JSON request body.');
  }
  const text = await request.text();
  if (text.length > 20_000) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

// Translate database error codes/messages into safe, user-facing errors.
const RPC_ERROR_MAP: Record<string, [number, string]> = {
  SLOT_UNAVAILABLE: [409, 'That time slot is no longer available. Please pick another time.'],
  ZONE_NOT_FOUND: [404, 'That gaming zone is not available.'],
  DURATION_NOT_FOUND: [400, 'That session length is not available for this zone.'],
  GAME_UNAVAILABLE: [409, 'That game is no longer bookable on this setup.'],
  INVALID_CONTROLLERS: [400, 'That number of extra controllers is not available for this setup.'],
  MEMBERSHIP_CONTROLLERS: [400, 'Use a membership code for a solo session, or choose a payment method for two players.'],
  PRICE_CHANGED: [409, 'The price changed. Review the updated total before booking.'],
  PLAN_NOT_FOUND: [404, 'That membership plan is not available.'],
  EVENT_NOT_FOUND: [404, 'That event could not be found.'],
  INVALID_PLAYERS: [400, 'The number of players is not valid for this zone.'],
  INVALID_PHONE: [400, 'Please enter a valid 10-digit Indian mobile number.'],
  INVALID_INPUT: [400, 'Some of the details you entered are invalid.'],
  OUTSIDE_OPENING_HOURS: [400, 'That time is outside our opening hours.'],
  VENUE_CLOSED: [409, 'The venue is closed during the selected time. Please choose another time.'],
  INVALID_SLOT: [400, 'Please choose one of the available start times.'],
  MEMBERSHIP_INVALID: [400, 'Membership code or registered mobile number is incorrect.'],
  MEMBERSHIP_EXPIRED: [400, 'This membership has expired. Please renew it at the venue.'],
  MEMBERSHIP_INSUFFICIENT_BALANCE: [400, 'This membership does not have enough minutes left for this session.'],
  BOOKING_NOT_FOUND: [404, 'We could not find a booking matching those details.'],
  INVALID_STATE: [409, 'This action is not allowed for the booking in its current state.'],
  INVALID_TRANSITION: [409, 'This booking status change is not allowed.'],
  PAYMENT_NOT_REQUIRED: [409, 'No payment is due for this booking.'],
  PAYMENT_ALREADY_SUBMITTED: [409, 'A payment reference has already been submitted and is awaiting verification.'],
  DUPLICATE_UPI_REFERENCE: [409, 'This UPI reference has already been used. Check the transaction in your UPI app or contact us.'],
  BOOKING_HOLD_EXPIRED: [409, 'This booking hold expired. Please contact us before making or submitting a payment.'],
  INVALID_PAYMENT: [400, 'The payment details are invalid.'],
  REGISTRATION_CLOSED: [409, 'Registration for this event is closed.'],
  EVENT_FULL: [409, 'This event is full.'],
  ALREADY_REGISTERED: [409, 'This mobile number is already registered for this event.'],
  CUSTOMER_NOT_FOUND: [404, 'That customer could not be found.'],
  MEMBERSHIP_NOT_FOUND: [404, 'That membership could not be found.'],
  PAYMENT_NOT_FOUND: [404, 'That payment could not be found.'],
  INVALID_BALANCE: [400, 'That adjustment would make the membership balance invalid.'],
};

export function mapRpcError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const message = typeof (error as { message?: unknown })?.message === 'string'
    ? (error as { message: string }).message
    : '';
  for (const [code, [status, friendly]] of Object.entries(RPC_ERROR_MAP)) {
    if (message.includes(code)) {
      return new ApiError(status, code, friendly);
    }
  }
  const pgCode = (error as { code?: string })?.code;
  if (pgCode === '23505' && message.includes('payments_live_upi_reference_idx')) {
    return new ApiError(409, 'DUPLICATE_UPI_REFERENCE', RPC_ERROR_MAP.DUPLICATE_UPI_REFERENCE[1]);
  }
  if (pgCode === '22P02' || pgCode === '22007' || pgCode === '22008' || pgCode === '23514') {
    return new ApiError(400, 'INVALID_INPUT', 'Some of the details you entered are invalid.');
  }
  console.error('Unhandled API error:', (error as { message?: string })?.message ?? error);
  return new ApiError(500, 'SERVER_ERROR', 'Something went wrong on our side. Please try again.');
}

export function withHandler(handler: Handler): Handler {
  return async (context: FunctionContext) => {
    try {
      return await handler(context);
    } catch (error) {
      const apiError = mapRpcError(error);
      return json({ error: { code: apiError.code, message: apiError.message } }, apiError.status);
    }
  };
}

export function methodNotAllowed(): Response {
  return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } }, 405);
}
