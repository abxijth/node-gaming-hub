import { json } from '../_lib/http';
import type { Handler } from '../_lib/types';

export const onRequest: Handler = async ({ request }) => {
  if (request.method !== 'GET') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } }, 405);
  return json({ ok: true });
};
