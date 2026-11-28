import type { CreateTodoInput, LoginResponse, Todo, UpdateTodoInput } from '@todo/shared';
import { BUILD_MODE } from '../buildMode';
import { API_URL } from '../config';
import { fakeRequest } from './fake';

// One function per server route. Each one names the route it calls, so the
// client → server link is written down here and is not just a URL string.

export function login(username: string, password: string): Promise<LoginResponse> {
  return request('POST', '/auth/login', undefined, { username, password });
}

export function getTodos(token: string): Promise<Todo[]> {
  return request('GET', '/todos', token);
}

export function createTodo(token: string, input: CreateTodoInput): Promise<Todo> {
  return request('POST', '/todos', token, input);
}

export function updateTodo(token: string, id: string, input: UpdateTodoInput): Promise<Todo> {
  return request('PATCH', `/todos/${id}`, token, input);
}

export function deleteTodo(token: string, id: string): Promise<void> {
  return request('DELETE', `/todos/${id}`, token);
}

async function request<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  // On Doppelgänger's Build tab, the fake server answers instead (fake.ts, ../buildMode.ts).
  if (BUILD_MODE) return fakeRequest<T>(method, path, token, body);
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
