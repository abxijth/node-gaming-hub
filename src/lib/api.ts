export class ApiClientError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (response.status === 404) {
      throw new ApiClientError(404, 'API_UNAVAILABLE', 'The booking service is not reachable. Please try again shortly.');
    }
    throw new ApiClientError(response.status, 'SERVER_ERROR', 'Unexpected response from the server. Please try again.');
  }
  const payload = (await response.json()) as T & { error?: { code?: string; message?: string } };
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      payload.error?.code ?? 'SERVER_ERROR',
      payload.error?.message ?? 'Something went wrong. Please try again.',
    );
  }
  return payload;
}

export async function apiPost<T>(path: string, body: Record<string, unknown>, options?: {
  token?: string;
  signal?: AbortSignal;
}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(options?.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: JSON.stringify(body),
      signal: options?.signal,
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
  }
  return parseResponse<T>(response);
}

export async function apiGet<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { headers: { accept: 'application/json' } });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection and try again.');
  }
  return parseResponse<T>(response);
}
