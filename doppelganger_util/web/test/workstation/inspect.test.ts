import { describe, expect, it } from 'vitest';
import type { Interaction } from '@doppelganger/extractor/schema';
import { matchObjects, plainEvent, triggers, withoutRoute, type ChainLink } from '../../src/workstation/inspect';

// The interactions the real app's code has, and chains read from the real app in a browser.
const at = (file: string, component: string, element: string, name: string, event: string, nameFrom: Interaction['nameFrom'], data: string[] = []): Interaction => ({
  key: `${file}#${component}/${element}[${name}]/${event}`,
  file,
  line: 1,
  component,
  element,
  name,
  nameFrom,
  event,
  data,
});
const interactions = [
  at('mobile/src/components/TodoItem.tsx', 'TodoItem', 'Pressable', 'Delete', 'onPress', 'label', ['todo.title']),
  at('mobile/src/components/TodoItem.tsx', 'TodoItem', 'Pressable', 'onToggle', 'onPress', 'handler'),
  at('mobile/src/components/AddTodoForm.tsx', 'AddTodoForm', 'Button', 'Add', 'onPress', 'label'),
  at('mobile/src/components/AddTodoForm.tsx', 'AddTodoForm', 'TextInput', 'New todo', 'onSubmitEditing', 'label'),
  at('mobile/src/screens/LoginScreen.tsx', 'LoginScreen', 'Button', 'Log in', 'onPress', 'label'),
];

const link = (name: string, handlers: string[] = [], label: string | null = null, text: string | null = null): ChainLink => ({ name, handlers, label, text });
const responder = ['onStartShouldSetResponder', 'onKeyDown', 'onResponderGrant', 'onResponderRelease', 'onClick'];

const deleteButton = [
  link('div', ['onKeyDown', 'onClick'], 'Delete keep me'),
  link('View', responder, 'Delete keep me'),
  link('Pressable', ['onPress'], 'Delete keep me'),
  link('Pressable', ['onPress'], 'Delete keep me'),
  link('div'),
  link('View'),
  link('TodoItem', ['onToggle', 'onDelete']),
  link('CellRenderer', ['onCellLayout']),
];
const toggleRow = [
  link('div', ['onKeyDown', 'onClick']),
  link('View', responder),
  link('Pressable', ['onPress']),
  link('Pressable', ['onPress']),
  link('div'),
  link('TodoItem', ['onToggle', 'onDelete']),
];
const addButton = [
  link('button', ['onKeyDown', 'onClick']),
  link('View', responder),
  link('TouchableOpacity', ['onPress']),
  link('Button', ['onPress'], 'Add'),
  link('View'),
  link('AddTodoForm', ['onAdd']),
  link('TodoListScreen'),
];
const titleField = [
  link('input', ['onBlur', 'onChange', 'onFocus', 'onKeyDown'], 'New todo'),
  link('TextInput', ['onChangeText', 'onSubmitEditing'], 'New todo'),
  link('View'),
  link('AddTodoForm', ['onAdd']),
];

const names = (chain: ChainLink[], list = interactions) => matchObjects(chain, list).map((object) => [object.name, object.actions.map((action) => action.event)]);

describe('matching what was clicked to the code', () => {
  it("finds the Delete button by its label's fixed text, ignoring the todo's title", () => {
    expect(names(deleteButton)).toEqual([['Delete', ['onPress']]]);
  });

  it('finds the unlabeled toggle row by elimination', () => {
    expect(names(toggleRow)).toEqual([['onToggle', ['onPress']]]);
  });

  it('looks past the inner pieces a Button is built from', () => {
    expect(names(addButton)).toEqual([['Add', ['onPress']]]);
  });

  it('offers a text field only its real actions, not typing', () => {
    expect(names(titleField)).toEqual([['New todo', ['onSubmitEditing']]]);
  });

  it('offers every action an object has', () => {
    const both = [...interactions, at('mobile/src/components/AddTodoForm.tsx', 'AddTodoForm', 'Button', 'Add', 'onLongPress', 'label')];
    const chain = addButton.map((step) => (step.name === 'Button' ? { ...step, handlers: ['onPress', 'onLongPress'] } : step));
    expect(names(chain, both)).toEqual([['Add', ['onLongPress', 'onPress']]]);
  });

  it('matches a web element by its text', () => {
    const send = at('web/src/Form.tsx', 'Form', 'button', 'Send', 'onClick', 'text');
    expect(names([link('button', ['onClick'], null, 'Send'), link('Form')], [send])).toEqual([['Send', ['onClick']]]);
  });

  it('offers both when two unlabeled objects in a component cannot be told apart', () => {
    const two = [
      at('a.tsx', 'Row', 'Pressable', '#1', 'onPress', 'position'),
      at('a.tsx', 'Row', 'Pressable', '#2', 'onPress', 'position'),
    ];
    expect(names([link('Pressable', ['onPress']), link('Row')], two)).toEqual([
      ['#1', ['onPress']],
      ['#2', ['onPress']],
    ]);
  });

  it('finds nothing for plain text or a component the code never mentions', () => {
    expect(names([link('div'), link('Text'), link('TodoItem')])).toEqual([]);
    expect(names([link('Pressable', ['onPress'], 'Delete x'), link('SomethingElse')])).toEqual([]);
  });
});

describe('events in words', () => {
  it('says what each event means', () => {
    expect(plainEvent('onPress')).toBe('press');
    expect(plainEvent('onSubmitEditing')).toBe('submit with Enter');
    expect(plainEvent('onSwipeLeft')).toBe('swipe left');
  });
});

describe('a button named by the text inside it', () => {
  const home = [
    at('src/screens/HomeScreen.tsx', 'HomeScreen', 'Pressable', 'Grocery list', 'onPress', 'text'),
    at('src/screens/HomeScreen.tsx', 'HomeScreen', 'Pressable', 'Invite a friend', 'onPress', 'text'),
  ];
  const pressed = (text: string) => [link('Text', [], null, text), link('Pressable', ['onPress'], null, text), link('View', [], null, 'Home Grocery list Invite a friend'), link('HomeScreen')];

  it('matches the one that was clicked, not its neighbour', () => {
    expect(matchObjects(pressed('Invite a friend'), home).map((object) => object.name)).toEqual(['Invite a friend']);
    expect(matchObjects(pressed('Grocery list'), home).map((object) => object.name)).toEqual(['Grocery list']);
  });
});

describe('finding a feature in the app (Inspect in reverse)', () => {
  const [del, toggle, add, field] = interactions;

  it("matches a feature's own trigger and not its neighbour in the same row", () => {
    expect(triggers(deleteButton, interactions, [del])).toBe(true);
    expect(triggers(toggleRow, interactions, [del])).toBe(false);
    expect(triggers(toggleRow, interactions, [toggle])).toBe(true);
    expect(triggers(deleteButton, interactions, [toggle])).toBe(false);
  });

  it('matches every trigger of a feature, such as the Add button and Enter in the field', () => {
    expect(triggers(addButton, interactions, [add, field])).toBe(true);
    expect(triggers(titleField, interactions, [add, field])).toBe(true);
    expect(triggers(addButton, interactions, [])).toBe(false);
  });
});

describe('screens renamed by Expo Router', () => {
  it('drops the file Expo Router adds to a screen name, groups and all', () => {
    expect(withoutRoute('RegisterScreen(./(auth)/register.tsx)')).toBe('RegisterScreen');
    expect(withoutRoute('HomeScreen(./index.tsx)')).toBe('HomeScreen');
    expect(withoutRoute('TodoItem')).toBe('TodoItem');
  });

  it('then finds the button on such a screen', () => {
    const register = [at('mobile/src/app/(auth)/register.tsx', 'RegisterScreen', 'PrimaryButton', 'handleRegister', 'onPress', 'handler')];
    const chain = [link('Pressable', ['onPress']), link('PrimaryButton', ['onPress']), link('View'), link(withoutRoute('RegisterScreen(./(auth)/register.tsx)'))];
    expect(matchObjects(chain, register).map((object) => object.name)).toEqual(['handleRegister']);
  });
});
