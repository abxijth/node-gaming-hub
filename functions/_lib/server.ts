import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from './http';
import type { Env } from './types';

export function getServiceClient(env: Env): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new ApiError(500, 'SERVER_CONFIG', 'The booking service is not configured yet.');
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function getClientIp(request: Request): string {
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

export async function enforceRateLimit(
  supabase: SupabaseClient,
  request: Request,
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<string> {
  const ip = getClientIp(request);
  const { data, error } = await supabase.rpc('check_rate_limit', {
    p_key: `${bucket}:${ip}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    // Fail closed on the booking path if rate limiting is unavailable.
    console.error('Rate limit check failed:', error.message);
    throw new ApiError(503, 'RATE_LIMIT_UNAVAILABLE', 'The service is temporarily unavailable. Please try again shortly.');
  }
  if (data === false) {
    throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please wait a moment and try again.');
  }
  return ip;
}

export async function verifyTurnstile(env: Env, _request: Request, token: unknown, ip: string): Promise<void> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (env.DEV_BYPASS_CAPTCHA === 'true' && env.ENVIRONMENT !== 'production') return;
    throw new ApiError(500, 'CAPTCHA_NOT_CONFIGURED', 'Human verification is not configured. Please contact the venue.');
  }
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new ApiError(400, 'CAPTCHA_FAILED', 'Please complete the human verification check.');
  }
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip && ip !== 'unknown') form.append('remoteip', ip);

  let success = false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const result = (await response.json()) as { success?: boolean };
    success = result.success === true;
  } catch (error) {
    console.error('Turnstile verification request failed:', error);
  }
  if (!success) {
    throw new ApiError(400, 'CAPTCHA_FAILED', 'Human verification failed. Please try again.');
  }
}
