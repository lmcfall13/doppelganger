import { randomUUID } from 'node:crypto';
import type { LoginResponse, User } from '@todo/shared';
import type { Store } from '../store/memoryStore';

// Stub auth: any username logs in, and a new username creates a user.
// There are no passwords. The toy app only needs a token that identifies a user.
export function login(store: Store, username: string): LoginResponse {
  const user = store.findUserByUsername(username) ?? createUser(store, username);
  const token = randomUUID();
  store.saveSession(token, user.id);
  return { token, user };
}

export function userIdForToken(store: Store, token: string): string | undefined {
  return store.findUserIdByToken(token);
}

function createUser(store: Store, username: string): User {
  const user = { id: randomUUID(), username };
  store.insertUser(user);
  return user;
}
