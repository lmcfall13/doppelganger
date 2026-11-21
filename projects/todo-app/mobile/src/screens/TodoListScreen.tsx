import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button, FlatList, StyleSheet, Text, View } from 'react-native';
import AddTodoForm from '../components/AddTodoForm';
import TodoItem from '../components/TodoItem';
import type { RootStackParamList } from '../navigation/types';
import { useAuth } from '../state/AuthContext';
import { useTodos } from '../state/TodosContext';

type Props = NativeStackScreenProps<RootStackParamList, 'Todos'>;

export default function TodoListScreen({ navigation }: Props) {
  const { user, signOut } = useAuth();
  const { todos, error, add, toggle, remove } = useTodos();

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
  footer: { flexDirection: 'row', justifyContent: 'space-between' },
});
