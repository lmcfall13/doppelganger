import type { FriendProgress, UserProfile } from '@todo/shared';
import type { Friend, Store } from '../store/store';

// What the friends card on My todos shows: for each of the caller's friends,
// how many todos they completed today and their streak. Days are UTC dates.

export function listFriendProgress(store: Store, userId: string, now: Date = new Date()): FriendProgress[] {
  return store.listFriends(userId).map((friend) => progressOf(store, friend, now));
}

/** One friend's row on the friends card. */
export function progressOf(store: Store, friend: Friend, now: Date = new Date()): FriendProgress {
  const today = now.toISOString().slice(0, 10);
  const days = store.listCompletionsByOwner(friend.id).map((completedAt) => completedAt.slice(0, 10));
  return {
    id: friend.id,
    username: friend.username,
    avatarUrl: friend.avatarUrl,
    doneToday: days.filter((day) => day === today).length,
    streak: countStreak(new Set(days), today),
  };
}

export type AddFriendResult =
  | { ok: true; friend: FriendProgress }
  | { ok: false; error: 'not_found' | 'self' };

/**
 * Becomes friends with someone straight away, both ways: each shows on the
 * other's friends card. Adding someone who is already a friend changes nothing.
 */
export function addFriend(store: Store, userId: string, friendId: string, now: Date = new Date()): AddFriendResult {
  if (friendId === userId) return { ok: false, error: 'self' };
  const friend = store.findProfileById(friendId);
  if (!friend) return { ok: false, error: 'not_found' };
  store.insertFriendship(userId, friend.id);
  store.insertFriendship(friend.id, userId);
  return { ok: true, friend: progressOf(store, friend, now) };
}

/** Anyone's profile, as the signed-in user (viewerId) sees it; undefined when no one has that id. */
export function getUserProfile(
  store: Store,
  viewerId: string,
  userId: string,
  now: Date = new Date(),
): UserProfile | undefined {
  const user = store.findProfileById(userId);
  if (!user) return undefined;
  const today = now.toISOString().slice(0, 10);
  const history = store.listCompletedTodosByOwner(user.id);
  const days = history.map((todo) => todo.completedAt.slice(0, 10));
  return {
    id: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    isFriend: store.areFriends(viewerId, user.id),
    streak: countStreak(new Set(days), today),
    doneToday: days.filter((day) => day === today).length,
    history,
  };
}

/**
 * Days in a row with at least one completion, ending today. A streak that ended
 * yesterday still counts, so it doesn't show 0 until the day is over.
 */
export function countStreak(days: Set<string>, today: string): number {
  const cursor = new Date(`${today}T00:00:00Z`);
  if (!days.has(today)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}
