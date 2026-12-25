// Minimal Cloudflare Pages Functions context types so the project does not need
// a heavy worker-types dependency for typechecking.

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  TURNSTILE_SECRET_KEY?: string;
  DEV_BYPASS_CAPTCHA?: string;
  ENVIRONMENT?: string;
}

export interface FunctionContext {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
  waitUntil: (promise: Promise<unknown>) => void;
  next: () => Promise<Response>;
}

export type Handler = (context: FunctionContext) => Promise<Response> | Response;
