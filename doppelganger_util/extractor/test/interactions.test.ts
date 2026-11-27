import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot, todoFixture } from '../src/config';
import { extractInteractions } from '../src/interactions';

const fixtures = path.dirname(fileURLToPath(new URL('./fixtures/interactions/', import.meta.url)));

describe('the real todo app', () => {
  const interactions = extractInteractions({ repoRoot, root: todoFixture.root, client: todoFixture.client });

  it('has exactly the 9 interactions a person can perform', () => {
    expect(interactions.map((interaction) => interaction.key)).toEqual([
      'mobile/src/components/AddTodoForm.tsx#AddTodoForm/Button[Add]/onPress',
      'mobile/src/components/AddTodoForm.tsx#AddTodoForm/TextInput[New todo]/onSubmitEditing',
      'mobile/src/components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress',
      'mobile/src/components/TodoItem.tsx#TodoItem/Pressable[onToggle]/onPress',
      'mobile/src/screens/LoginScreen.tsx#LoginScreen/Button[Log in]/onPress',
      'mobile/src/screens/LoginScreen.tsx#LoginScreen/TextInput[Password]/onSubmitEditing',
      'mobile/src/screens/LoginScreen.tsx#LoginScreen/TextInput[Username]/onSubmitEditing',
      'mobile/src/screens/TodoListScreen.tsx#TodoListScreen/Button[Log out]/onPress',
      'mobile/src/screens/TodoListScreen.tsx#TodoListScreen/Button[Stats]/onPress',
    ]);
  });

  it.runIf(process.platform === 'win32')('finds them however the path to the repo is capitalized', () => {
    const lower = extractInteractions({ repoRoot: repoRoot.toLowerCase(), root: todoFixture.root, client: todoFixture.client });
    expect(lower.map((interaction) => interaction.key)).toEqual(interactions.map((interaction) => interaction.key));
  });

  it('records where each name came from', () => {
    const from = Object.fromEntries(interactions.map((interaction) => [interaction.name, interaction.nameFrom]));
    expect(from).toMatchObject({ Delete: 'label', onToggle: 'handler', Add: 'label', 'New todo': 'label', 'Log in': 'label' });
  });

  it("keeps a todo's title out of the delete button's key", () => {
    const remove = interactions.find((interaction) => interaction.name === 'Delete');
    expect(remove?.data).toEqual(['todo.title']);
    expect(remove?.key).not.toContain('title');
  });
});

describe('the rules', () => {
  const interactions = extractInteractions({ repoRoot: fixtures, root: '.', client: 'interactions' });
  const keys = interactions.map((interaction) => interaction.key.replace('interactions/src/Row.tsx#', ''));

  it('finds real elements and names each from its fixed text, then its handler, then its position', () => {
    expect(keys).toEqual([
      'Row/Button[Save]/onPress',
      'Row/Button[Save]/onPress~2',
      'Row/Pressable[#3]/onPress',
      'Row/Pressable[#5]/onPress',
      'Row/Pressable[Open]/onPress',
      'Row/Pressable[Remove]/onPress',
      'Row/Pressable[save]/onPress',
      'Row/TextInput[Note]/onSubmitEditing',
      'Row/button[Send]/onClick',
    ]);
  });

  it('drops typing and props passed to our own components', () => {
    expect(keys.some((key) => key.includes('onChangeText'))).toBe(false);
    expect(keys.some((key) => key.startsWith('Page/'))).toBe(false);
  });

  it('records a name from text and from position', () => {
    expect(interactions.find((interaction) => interaction.name === 'Send')?.nameFrom).toBe('text');
    expect(interactions.find((interaction) => interaction.name === '#3')?.nameFrom).toBe('position');
    expect(interactions.find((interaction) => interaction.name === 'Open')?.nameFrom).toBe('text');
  });

  it('separates a template label into its fixed name and its data', () => {
    const remove = interactions.find((interaction) => interaction.name === 'Remove');
    expect(remove?.data).toEqual(['props.title']);
  });

  it('records a computed label as data and names the element another way', () => {
    const save = interactions.find((interaction) => interaction.name === 'save');
    expect(save?.data).toEqual(['props.label']);
  });

  it('gives the same result on every run', () => {
    expect(extractInteractions({ repoRoot: fixtures, root: '.', client: 'interactions' })).toEqual(interactions);
  });
});
