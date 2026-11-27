import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { LoginResponse, User } from '@todo/shared';
import type { Store } from '../store/store';

// Username and password. The first login with a new username creates the user
// with that password; after that, the password has to match.
// The token is still simply the user's id: it says who is calling once they have
// logged in, but it never expires (a separate change would replace it).
// Returns undefined when the password is wrong.
export function login(store: Store, username: string, password: string): LoginResponse | undefined {
  const existing = store.findUserByUsername(username);
  if (!existing) {
    const user = createUser(store, username, password);
    return { token: user.id, user };
  }
  const stored = store.findPasswordHash(existing.id);
  if (stored === '') {
    // A user from before passwords existed: the first password they log in with becomes theirs.
    store.setPasswordHash(existing.id, hashPassword(password));
    return { token: existing.id, user: existing };
  }
  if (!stored || !verifyPassword(password, stored)) return undefined;
  return { token: existing.id, user: existing };
}

export function userIdForToken(store: Store, token: string): string | undefined {
  return store.findUserById(token)?.id;
}

function createUser(store: Store, username: string, password: string): User {
  const user = { id: randomUUID(), username };
  store.insertUser(user, hashPassword(password));
  return user;
}

const KEY_LENGTH = 64;

// scrypt with a random 16-byte salt, stored as "salt:hash" in hex.
function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LENGTH);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

// Compares in constant time, so how long it takes says nothing about the password.
function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
