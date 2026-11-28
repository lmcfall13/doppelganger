import type { MyProfile } from '@todo/shared';
import type { Store } from '../store/store';

// The signed-in user's own profile. The username is the only name a user has,
// so renaming also changes the name they log in with.

export const MAX_NAME_LENGTH = 30;

export function getMyProfile(store: Store, userId: string): MyProfile | undefined {
  const user = store.findProfileById(userId);
  return user && { id: user.id, username: user.username, avatarUrl: user.avatarUrl };
}

export type RenameResult =
  | { ok: true; profile: MyProfile }
  | { ok: false; error: 'invalid' | 'taken'; message: string };

/** Trims the name; it must be 1 to 30 characters, and no one else may have it, ignoring capitals. */
export function renameMe(store: Store, userId: string, username: string): RenameResult {
  const name = username.trim();
  if (name.length < 1 || name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: 'invalid', message: `A name is 1 to ${MAX_NAME_LENGTH} characters` };
  }
  const holder = store.findUserByUsernameNoCase(name);
  if (holder && holder.id !== userId) {
    return { ok: false, error: 'taken', message: `Someone already goes by ${name}` };
  }
  store.setUsername(userId, name);
  const profile = getMyProfile(store, userId);
  if (!profile) return { ok: false, error: 'invalid', message: 'Not logged in' };
  return { ok: true, profile };
}
