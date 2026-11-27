import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { personColor } from '../theme';
import type { FriendProgress } from '@todo/shared';
import * as api from '../api/client';
import { useAuth } from '../state/AuthContext';

// The friends card on My todos: each friend's picture, name, todos done today
// and streak, from GET /friends.

export default function FriendsCard({ onOpenFriend }: { onOpenFriend: (userId: string) => void }) {
  const { token } = useAuth();
  const [friends, setFriends] = useState<FriendProgress[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api
      .getFriends(token)
      .then(setFriends)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [token]);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Friends</Text>
      {error && <Text style={styles.muted}>{error}</Text>}
      {friends?.length === 0 && <Text style={styles.muted}>No friends yet.</Text>}
      {friends?.map((friend) => (
        <Pressable
          key={friend.id}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Open ${friend.username}'s profile`}
          onPress={() => onOpenFriend(friend.id)}
        >
          {friend.avatarUrl ? (
            <Image source={{ uri: friend.avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, { backgroundColor: personColor(friend.id) }]}>
              <Text style={styles.initial}>{friend.username.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <View style={styles.text}>
            <Text style={styles.name}>{friend.username}</Text>
            <Text style={styles.muted}>{friend.doneToday} done today</Text>
          </View>
          <Text style={[styles.streak, friend.streak === 0 && styles.noStreak]}>🔥 {friend.streak}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'center',
    width: '85%',
    padding: 12,
    gap: 10,
    borderRadius: 12,
    backgroundColor: '#f5f5f7',
  },
  title: { fontWeight: '600', fontSize: 16, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  pressed: { opacity: 0.6 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#fff', fontWeight: '700', fontSize: 16 },
  text: { flex: 1 },
  name: { fontWeight: '500' },
  muted: { color: '#777', fontSize: 12 },
  streak: { fontWeight: '600', color: '#e65100' },
  noStreak: { color: '#aaa' },
});
