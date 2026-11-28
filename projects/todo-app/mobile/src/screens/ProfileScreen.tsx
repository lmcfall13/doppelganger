import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CompletedTodo, UserProfile } from '@todo/shared';
import * as api from '../api/client';
import { FAKE_PROFILE_ID } from '../api/fake';
import type { RootStackParamList } from '../navigation/types';
import { useAuth } from '../state/AuthContext';
import { colors, personColor, radius, space, type } from '../theme';

// Someone's profile: their picture, name, whether you're friends, and the todos they've finished.
// The top of the screen takes their own colour, the one behind their initial on the Friends card.

type Props = NativeStackScreenProps<RootStackParamList, 'Profile'>;

export default function ProfileScreen({ navigation, route }: Props) {
  const userId = route.params?.userId ?? FAKE_PROFILE_ID;
  const tint = personColor(userId);
  const { token } = useAuth();
  const insets = useSafeAreaInsets();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // The header joins the band, so the colour runs from the top of the screen.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: profile?.username ?? 'Profile',
      headerStyle: { backgroundColor: tint },
      headerTintColor: colors.onPerson,
      headerShadowVisible: false,
    });
  }, [navigation, tint, profile?.username]);

  const load = useCallback(() => {
    if (!token) return;
    setError(null);
    setProfile(null);
    api
      .getProfile(token, userId)
      .then(setProfile)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [token, userId]);

  useEffect(load, [load]);

  const addFriend = () => {
    if (!token || !profile) return;
    setAdding(true);
    setAddError(null);
    api
      .addFriend(token, { userId: profile.id })
      .then(() => setProfile({ ...profile, isFriend: true }))
      .catch((e) => setAddError(e instanceof Error ? e.message : String(e)))
      .finally(() => setAdding(false));
  };

  if (error) {
    return (
      <View style={[styles.screen, styles.centred]}>
        <View style={[styles.band, styles.bandShort, { backgroundColor: tint }]} />
        <Text style={styles.heading}>This profile didn't load</Text>
        <Text style={styles.muted}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={load} style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.screen}>
        <View style={[styles.band, { backgroundColor: tint }]}>
          <ActivityIndicator color={colors.onPerson} accessibilityLabel="Loading profile" />
        </View>
      </View>
    );
  }

  const sections = groupByDay(profile.history);

  return (
    <SectionList
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
      sections={sections}
      keyExtractor={(todo) => todo.id}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <>
          <View style={[styles.band, { backgroundColor: tint }]}>
            {profile.avatarUrl ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} accessibilityLabel={`${profile.username}'s picture`} />
            ) : (
              <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
                <Text style={[styles.initial, { color: tint }]}>{profile.username.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <Text style={styles.name} accessibilityRole="header">{profile.username}</Text>
            {profile.isFriend ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>✓ Friends</Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Add ${profile.username} as a friend`}
                accessibilityState={{ busy: adding, disabled: adding }}
                disabled={adding}
                onPress={addFriend}
                style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              >
                {adding ? <ActivityIndicator color={tint} /> : <Text style={[styles.addText, { color: tint }]}>Add friend</Text>}
              </Pressable>
            )}
            {addError && <Text style={styles.onBandError}>{addError}</Text>}
          </View>

          <View style={styles.facts}>
            <Text style={[styles.fact, profile.streak > 0 ? styles.streak : styles.muted]}>
              🔥 {profile.streak} {profile.streak === 1 ? 'day' : 'days'}
            </Text>
            <Text style={styles.fact}>{profile.doneToday} done today</Text>
          </View>
        </>
      }
      renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Text style={[styles.tick, { color: tint }]}>✓</Text>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.time}>{timeOf(item.completedAt)}</Text>
        </View>
      )}
      ListEmptyComponent={
        <Text style={[styles.muted, styles.empty]}>{profile.username} hasn't finished a todo yet.</Text>
      }
    />
  );
}

/** Today, Yesterday, then the date: newest day first, as the history comes. */
function groupByDay(history: CompletedTodo[]) {
  const sections: { title: string; data: CompletedTodo[] }[] = [];
  for (const todo of history) {
    const title = dayLabel(todo.completedAt);
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.data.push(todo);
    else sections.push({ title, data: [todo] });
  }
  return sections;
}

function dayLabel(iso: string): string {
  const day = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return 'Today';
  if (day.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.chalk },
  centred: { alignItems: 'center', gap: space.md },
  band: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
    alignItems: 'flex-start',
    minHeight: 220,
    justifyContent: 'flex-end',
  },
  bandShort: { alignSelf: 'stretch', minHeight: 96, marginBottom: space.xl },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: radius.avatar,
    backgroundColor: colors.onPerson,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 32, lineHeight: 38, fontWeight: '800' },
  name: { ...type.name, color: colors.onPerson },
  chip: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    borderWidth: 1.5,
    borderColor: colors.onPerson,
  },
  chipText: { ...type.small, fontWeight: '700', color: colors.onPerson },
  addButton: {
    minHeight: 44,
    minWidth: 132,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.onPerson,
  },
  pressed: { opacity: 0.8 },
  addText: { ...type.button },
  onBandError: { ...type.small, color: colors.onPerson },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xl,
    paddingHorizontal: space.xl,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rule,
  },
  fact: { ...type.fact, color: colors.ink },
  streak: { color: colors.ember },
  day: { ...type.heading, color: colors.ink, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: space.md, paddingHorizontal: space.xl, paddingVertical: space.sm },
  tick: { ...type.body, fontWeight: '700' },
  title: { ...type.body, color: colors.ink, flex: 1 },
  time: { ...type.small, color: colors.slate },
  heading: { ...type.heading, color: colors.ink, paddingHorizontal: space.xl, textAlign: 'center' },
  muted: { ...type.body, color: colors.slate },
  empty: { paddingHorizontal: space.xl, paddingTop: space.xl },
  retry: {
    minHeight: 44,
    paddingHorizontal: space.xl,
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.ink,
  },
  retryText: { ...type.button, color: colors.chalk },
});
