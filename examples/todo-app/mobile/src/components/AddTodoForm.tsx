import { useState } from 'react';
import { Button, StyleSheet, TextInput, View } from 'react-native';

interface Props {
  onAdd(title: string): Promise<void>;
}

export default function AddTodoForm({ onAdd }: Props) {
  const [title, setTitle] = useState('');

  async function submit() {
    if (title.trim() === '') return;
    await onAdd(title.trim());
    setTitle('');
  }

  return (
    <View style={styles.row}>
      <TextInput
        style={styles.input}
        placeholder="New todo"
        value={title}
        onChangeText={setTitle}
        onSubmitEditing={submit}
      />
      <Button title="Add" onPress={submit} disabled={title.trim() === ''} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderColor: '#ccc', borderRadius: 6, padding: 10 },
});
