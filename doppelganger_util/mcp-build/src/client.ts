// Calls Doppelganger's HTTP API. The MCP tools are thin wrappers over it, so the
// agent and the page always change the same records.

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type Api = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T>;

export function createApiClient(baseUrl: string): Api {
  return async (method, path, body) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) {
      const message = parsed && typeof parsed === 'object' && 'error' in parsed ? String((parsed as { error: unknown }).error) : `${res.status} ${res.statusText}`;
      throw new ApiFailure(res.status, message);
    }
    return parsed as never;
  };
}

/** A key or node ID as one path segment. */
export const segment = (value: string) => encodeURIComponent(value);
