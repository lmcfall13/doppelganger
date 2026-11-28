import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FriendProgress, MyProfile } from '@todo/shared';
import * as api from '../api/client';
import type { RootStackParamList } from '../navigation/types';
import { useAuth } from '../state/AuthContext';
import { colors, personColor, radius, space, type } from '../theme';

// Your own page: your picture, name and colour across the top, and your friends below.
// Tap Edit and your name becomes a field right where it's shown, still on your colour.

type Props = NativeStackScreenProps<RootStackParamList, 'UserProfile'>;

export default function UserProfileScreen({ navigation }: Props) {
  const { token, user, updateUser } = useAuth();
  const tint = personColor(user?.id ?? '');
  const insets = useSafeAreaInsets();

  const [me, setMe] = useState<MyProfile | null>(null);
  const [friends, setFriends] = useState<FriendProgress[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    setError(null);
    setMe(null);
    Promise.all([api.getMyProfile(token), api.getFriends(token)])
      .then(([profile, list]) => {
        setMe(profile);
        setFriends(list);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [token]);

  useEffect(load, [load]);

  const startEditing = useCallback(() => {
    if (!me) return;
    setName(me.username);
    setSaveError(null);
    setEditing(true);
  }, [me]);

  // The header joins the band. Edit sits at its right until you're editing.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'You',
      headerStyle: { backgroundColor: tint },
      headerTintColor: colors.onPerson,
      headerShadowVisible: false,
      headerRight: () =>
        me && !editing ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Edit your profile" onPress={startEditing} hitSlop={12} style={styles.headerButton}>
            <Text style={styles.headerButtonText}>Edit</Text>
          </Pressable>
        ) : null,
    });
  }, [navigation, tint, me, editing, startEditing]);

  const save = () => {
    if (!token || !me) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setSaveError('Your name can’t be empty');
      return;
    }
    setSaving(true);
    setSaveError(null);
    api
      .updateMyProfile(token, { username: trimmed })
      .then((updated) => {
        setMe(updated);
        updateUser({ id: updated.id, username: updated.username });
        setEditing(false);
      })
      .catch((e) => setSaveError(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false));
  };

  if (error) {
    return (
      <View style={[styles.screen, styles.centred]}>
        <View style={[styles.band, styles.bandShort, { backgroundColor: tint }]} />
        <Text style={styles.heading}>Your profile didn't load</Text>
        <Text style={styles.muted}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={load} style={styles.retry}>
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (!me || !friends) {
    return (
      <View style={styles.screen}>
        <View style={[styles.band, { backgroundColor: tint }]}>
          <ActivityIndicator color={colors.onPerson} accessibilityLabel="Loading your profile" />
        </View>
      </View>
    );
  }

  const band = (
    <View style={[styles.band, { backgroundColor: tint }]}>
      <View style={styles.avatarRow}>
        {me.avatarUrl ? (
          <Image source={{ uri: me.avatarUrl }} style={styles.avatar} accessibilityLabel="Your picture" />
        ) : (
          <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no">
            <Text style={[styles.initial, { color: tint }]}>{(editing ? name : me.username).charAt(0).toUpperCase() || '?'}</Text>
          </View>
        )}
        {editing && (
          // Picking a photo needs expo-image-picker, which isn't installed yet.
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            accessibilityHint="Changing your picture isn't available yet"
            disabled
            style={[styles.ghostButton, styles.disabled]}
          >
            <Text style={styles.ghostText}>Change picture</Text>
          </Pressable>
        )}
      </View>

      {editing ? (
        <View style={styles.form}>
          <Text style={styles.label} nativeID="name-label">Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            accessibilityLabelledBy="name-label"
            accessibilityLabel="Name"
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            returnKeyType="done"
            onSubmitEditing={save}
            editable={!saving}
            style={styles.input}
          />
          {saveError && <Text style={styles.onBandError} accessibilityLiveRegion="polite">{saveError}</Text>}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => setEditing(false)}
              style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}
            >
              <Text style={styles.ghostText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: saving, disabled: saving }}
              disabled={saving}
              onPress={save}
              style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
            >
              {saving ? <ActivityIndicator color={tint} /> : <Text style={[styles.saveText, { color: tint }]}>Save</Text>}
            </Pressable>
          </View>
        </View>
      ) : (
        <Text style={styles.name} accessibilityRole="header">{me.username}</Text>
      )}
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        data={friends}
        keyExtractor={(friend) => friend.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
        ListHeaderComponent={
          <>
            {band}
            <Text style={styles.section}>{friends.length === 1 ? '1 friend' : `${friends.length} friends`}</Text>
          </>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.username}'s profile`}
            onPress={() => navigation.navigate('Profile', { userId: item.id })}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            {item.avatarUrl ? (
              <Image source={{ uri: item.avatarUrl }} style={styles.smallAvatar} />
            ) : (
              <View style={[styles.smallAvatar, { backgroundColor: personColor(item.id) }]}>
                <Text style={styles.smallInitial}>{item.username.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <Text style={styles.friendName}>{item.username}</Text>
            <Text style={[styles.streak, item.streak === 0 && styles.noStreak]}>🔥 {item.streak}</Text>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          <Text style={[styles.muted, styles.empty]}>No friends yet. Open someone's profile and tap Add friend.</Text>
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.chalk },
  centred: { alignItems: 'center', gap: space.md },
  headerButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  headerButtonText: { ...type.button, color: colors.onPerson },
  band: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
    minHeight: 200,
    justifyContent: 'flex-end',
  },
  bandShort: { alignSelf: 'stretch', minHeight: 96, marginBottom: space.xl },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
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
  form: { gap: space.sm },
  label: { ...type.small, fontWeight: '700', color: colors.onPerson },
  input: {
    ...type.name,
    minHeight: 56,
    paddingHorizontal: space.md,
    borderRadius: radius.button,
    backgroundColor: colors.onPerson,
    color: colors.ink,
  },
  onBandError: { ...type.small, color: colors.onPerson, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.md, marginTop: space.xs },
  ghostButton: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.onPerson,
  },
  ghostText: { ...type.button, color: colors.onPerson },
  saveButton: {
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.onPerson,
  },
  saveText: { ...type.button },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.7 },
  section: { ...type.heading, color: colors.ink, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.xl },
  smallAvatar: { width: 40, height: 40, borderRadius: radius.avatar, alignItems: 'center', justifyContent: 'center' },
  smallInitial: { ...type.button, color: colors.onPerson },
  friendName: { ...type.body, color: colors.ink, flex: 1 },
  streak: { ...type.fact, color: colors.ember },
  noStreak: { color: colors.slate },
  chevron: { ...type.heading, color: colors.slate },
  heading: { ...type.heading, color: colors.ink, paddingHorizontal: space.xl, textAlign: 'center' },
  muted: { ...type.body, color: colors.slate },
  empty: { paddingHorizontal: space.xl },
  retry: {
    minHeight: 44,
    paddingHorizontal: space.xl,
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.ink,
  },
  retryText: { ...type.button, color: colors.chalk },
});
