import { Button, Pressable, TextInput } from 'react-native';
import { computed, missing, removeA } from './api';
import { useA, useB } from './state';

function Row({ onGo }: { onGo(): void }) {
  return <Pressable onPress={onGo} accessibilityLabel="Remove" />;
}

function Holder(props: { onSave(): void }) {
  return <Button title="Save" onPress={props.onSave} />;
}

function Twice({ onGo }: { onGo(): void }) {
  return <Pressable onPress={onGo} accessibilityLabel="Twice" />;
}

export function Screen({ path }: { path: string }) {
  const { signIn, signOut } = useA();
  const { signInB, signOutB } = useB();

  function save() {
    void removeA('4');
  }

  // Stands in for React Navigation's navigation prop.
  const navigation = { navigate: (_name: string) => {} };

  return (
    <>
      <Button title="Sign in A" onPress={signIn} />
      <Button title="Sign out A" onPress={signOut} />
      <Button title="Sign in B" onPress={signInB} />
      <Button title="Sign out B" onPress={signOutB} />
      <Row onGo={() => void removeA('1')} />
      <Holder onSave={() => void removeA('2')} />
      <Button title="Nothing" onPress={() => console.log('no server')} />
      <Button title="Direct" onPress={() => void fetch('/x')} />
      <Button title="Computed" onPress={() => void computed(path)} />
      <Button title="Missing" onPress={() => void missing()} />
      <Button title="Save it" onPress={save} />
      <TextInput placeholder="Note" onSubmitEditing={save} />
      <Twice onGo={save} />
      <Twice onGo={() => void removeA('5')} />
      <Button title="Go" onPress={() => navigation.navigate('Other')} />
    </>
  );
}
