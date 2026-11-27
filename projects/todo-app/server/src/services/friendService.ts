import type { FriendProgress } from '@todo/shared';
import type { Store } from '../store/store';

// What the friends card on My todos shows: for each of the caller's friends,
// how many todos they completed today and their streak. Days are UTC dates.

export function listFriendProgress(store: Store, userId: string, now: Date = new Date()): FriendProgress[] {
  const today = now.toISOString().slice(0, 10);
  return store.listFriends(userId).map((friend) => {
    const days = store.listCompletionsByOwner(friend.id).map((completedAt) => completedAt.slice(0, 10));
    return {
      id: friend.id,
      username: friend.username,
      avatarUrl: friend.avatarUrl,
      doneToday: days.filter((day) => day === today).length,
      streak: countStreak(new Set(days), today),
    };
  });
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
