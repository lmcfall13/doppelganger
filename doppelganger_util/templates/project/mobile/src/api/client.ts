import type { Health } from '@__SLUG__/shared';
import { API_URL } from '../config';

// One function per server route. Each one names the route it calls with request(method,
// path), so the link from the app to the server is written down here, and Doppelgänger
// can follow a button to the server code it reaches.

export function getHealth(): Promise<Health> {
  return request('GET', '/health');
}

async function request<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.error ?? `${method} ${path} failed with ${res.status}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
