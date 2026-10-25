import request from 'supertest';
import { createApp } from '../src/app';
import { createSqliteStore } from '../src/store/sqliteStore';

// Each call gets its own in-memory database, so every test starts empty.
export function freshApp() {
  return createApp(createSqliteStore(':memory:'));
}

export async function loginAs(app: ReturnType<typeof freshApp>, username: string) {
  const res = await request(app).post('/auth/login').send({ username });
  return { token: res.body.token as string, auth: `Bearer ${res.body.token}` };
}
