import { Button, Pressable, Text, TextInput } from 'react-native';

export function Row(props: { title: string; label: string; onRemove(): void; onSave(): void }) {
  return (
    <>
      {/* The title is data: only "Remove" belongs in the key. */}
      <Pressable onPress={props.onRemove} accessibilityLabel={`Remove ${props.title}`}>
        <Text>x</Text>
      </Pressable>
      {/* A computed label is data too, so the handler names this one. */}
      <Pressable onPress={save} accessibilityLabel={props.label} />
      {/* Typing is not an action, but submitting is. */}
      <TextInput placeholder="Note" onChangeText={save} onSubmitEditing={save} />
      {/* An inline handler with no label has only its position. */}
      <Pressable onPress={() => save()} />
      {/* Two elements that read the same. */}
      <Button title="Save" onPress={save} />
      <Button title="Save" onPress={save} />
      {/* A web element, named by its text. */}
      <button onClick={save}>Send</button>
      {/* Fixed text nested inside, the way a React Native button is written. */}
      <Pressable onPress={() => save()}>
        <Text>Open</Text>
      </Pressable>
      {/* Text shown only sometimes is not a name. */}
      <Pressable onPress={() => save()}>{props.title && <Text>Done</Text>}</Pressable>
    </>
  );

  function save() {
    props.onSave();
  }
}

export function Page() {
  // A prop on our own component only passes a function along.
  return <Row title="a" label="b" onRemove={() => {}} onSave={() => {}} />;
}
