import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect } from 'react';
import { Button, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, personColor, radius, type } from '../theme';
import AddTodoForm from '../components/AddTodoForm';
import FriendsCard from '../components/FriendsCard';
import TodoItem from '../components/TodoItem';
import type { RootStackParamList } from '../navigation/types';
import { useAuth } from '../state/AuthContext';
import { useTodos } from '../state/TodosContext';

type Props = NativeStackScreenProps<RootStackParamList, 'Todos'>;

export default function TodoListScreen({ navigation }: Props) {
  const { user, signOut } = useAuth();
  const { todos, error, add, toggle, remove } = useTodos();

  // Your initial in your colour, at the top right: opens your own page.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        user ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open your profile"
            onPress={() => navigation.navigate('UserProfile')}
            hitSlop={8}
            style={styles.meButton}
          >
            <View style={[styles.meCircle, { backgroundColor: personColor(user.id) }]}>
              <Text style={styles.meInitial}>{user.username.charAt(0).toUpperCase()}</Text>
            </View>
          </Pressable>
        ) : null,
    });
  }, [navigation, user]);

  return (
    <View style={styles.container}>
      <Text style={styles.greeting}>Logged in as {user?.username}</Text>
      <AddTodoForm onAdd={add} />
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={todos}
        keyExtractor={(todo) => todo.id}
        renderItem={({ item }) => (
          <TodoItem todo={item} onToggle={() => toggle(item)} onDelete={() => remove(item)} />
        )}
        ListEmptyComponent={<Text style={styles.empty}>No todos yet.</Text>}
        // Right after the last todo, scrolling with the list.
        ListFooterComponent={<View style={styles.friends}><FriendsCard onOpenFriend={(userId) => navigation.navigate('Profile', { userId })} /></View>}
      />
      <View style={styles.footer}>
        <Button title="Stats" onPress={() => navigation.navigate('Stats')} />
        <Button title="Log out" onPress={signOut} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 12 },
  greeting: { color: '#555' },
  error: { color: '#b00020' },
  empty: { color: '#888', paddingVertical: 12 },
  friends: { paddingVertical: 16 },
  footer: { flexDirection: 'row', justifyContent: 'space-between' },
  meButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  meCircle: { width: 32, height: 32, borderRadius: radius.avatar, alignItems: 'center', justifyContent: 'center' },
  meInitial: { ...type.button, color: colors.onPerson },
});
