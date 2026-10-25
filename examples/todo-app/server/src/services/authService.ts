import { randomUUID } from 'node:crypto';
import type { LoginResponse, User } from '@todo/shared';
import type { Store } from '../store/store';

// Stub auth: any username logs in, and a new username creates a user.
// There are no passwords, so the token is simply the user's id. It says who is
// calling, not that they proved it. A random session token would add nothing.
export function login(store: Store, username: string): LoginResponse {
  const user = store.findUserByUsername(username) ?? createUser(store, username);
  return { token: user.id, user };
}

export function userIdForToken(store: Store, token: string): string | undefined {
  return store.findUserById(token)?.id;
}

function createUser(store: Store, username: string): User {
  const user = { id: randomUUID(), username };
  store.insertUser(user);
  return user;
}
