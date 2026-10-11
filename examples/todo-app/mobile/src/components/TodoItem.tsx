import type { Todo } from '@todo/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface Props {
  todo: Todo;
  onToggle(): void;
  onDelete(): void;
}

export default function TodoItem({ todo, onToggle, onDelete }: Props) {
  return (
    <View style={styles.row}>
      <Pressable style={styles.main} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: todo.done }}>
        <Text style={styles.box}>{todo.done ? '☑' : '☐'}</Text>
        <Text style={[styles.title, todo.done && styles.done]}>{todo.title}</Text>
      </Pressable>
      <Pressable onPress={onDelete} accessibilityLabel={`Delete ${todo.title}`}>
        <Text style={styles.delete}>Delete</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { fontSize: 18 },
  title: { fontSize: 16 },
  done: { textDecorationLine: 'line-through', color: '#888' },
  delete: { color: '#b00020' },
});
