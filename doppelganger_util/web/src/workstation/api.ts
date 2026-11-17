// Calls to the server's /api from the page. Each answers { ok, data } or { ok: false, error }
// with the server's message, so callers can show it.

export type ApiAnswer<T> = { ok: true; data: T } | { ok: false; error: string };

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiAnswer<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) return { ok: false, error: data.error ?? `${res.status} ${res.statusText}` };
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'The graph server did not answer' };
  }
}

export const seg = (value: string) => encodeURIComponent(value);
