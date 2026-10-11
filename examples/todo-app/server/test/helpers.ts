import request from 'supertest';
import { createApp } from '../src/app';
import { createMemoryStore } from '../src/store/memoryStore';

export function freshApp() {
  return createApp(createMemoryStore());
}

export async function loginAs(app: ReturnType<typeof freshApp>, username: string) {
  const res = await request(app).post('/auth/login').send({ username });
  return { token: res.body.token as string, auth: `Bearer ${res.body.token}` };
}
