import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot, todoApp } from '../src/config';
import { findScreens } from '../src/screens';

// Screens and links as React Navigation has them: the navigator registers each screen, and
// navigation.navigate('Name') in a screen's file is a link.

describe('the real todo app', () => {
  const map = findScreens(path.join(repoRoot, todoApp.root));

  it('finds each screen the navigator registers, with its title, file and component', () => {
    expect(map.problems).toEqual([]);
    expect(map.screens).toEqual([
      { name: 'Todos', title: 'My todos', file: 'mobile/src/screens/TodoListScreen.tsx', component: 'TodoListScreen', links: ['Stats'] },
      { name: 'Stats', title: 'Stats', file: 'mobile/src/screens/StatsScreen.tsx', component: 'StatsScreen', links: [] },
      { name: 'Login', title: 'Log in', file: 'mobile/src/screens/LoginScreen.tsx', component: 'LoginScreen', links: [] },
    ]);
    expect(map.unlisted).toEqual([]);
  });
});

describe('a project being built', () => {
  function project(files: Record<string, string>) {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-screens-'));
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), text);
    }
    return dir;
  }
  const navigator = (screens: string) => `
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from '../screens/HomeScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
const Stack = createNativeStackNavigator();
export default function RootNavigator() {
  return <Stack.Navigator>${screens}</Stack.Navigator>;
}`;
  const home = `export default function HomeScreen({ navigation }: any) {
  return <Pressable onPress={() => navigation.navigate('Settings')}><Text>Settings</Text></Pressable>;
}`;

  it('reads named and default exports, and a name or title written in braces', () => {
    const dir = project({
      'mobile/src/navigation/RootNavigator.tsx': navigator(`
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name={'Settings'} component={SettingsScreen} options={{ title: 'Your settings' }} />`),
      'mobile/src/screens/HomeScreen.tsx': home,
      'mobile/src/screens/SettingsScreen.tsx': `export function SettingsScreen() { return null; }`,
    });
    expect(findScreens(dir).screens).toEqual([
      { name: 'Home', title: 'Home', file: 'mobile/src/screens/HomeScreen.tsx', component: 'HomeScreen', links: ['Settings'] },
      { name: 'Settings', title: 'Your settings', file: 'mobile/src/screens/SettingsScreen.tsx', component: 'SettingsScreen', links: [] },
    ]);
  });

  it('reports a screen file the navigator does not use, with the title from its heading', () => {
    const dir = project({
      'mobile/src/navigation/RootNavigator.tsx': navigator(`<Stack.Screen name="Home" component={HomeScreen} />`),
      'mobile/src/screens/HomeScreen.tsx': home,
      'mobile/src/screens/SettingsScreen.tsx': `export function SettingsScreen() { return null; }`,
      'mobile/src/screens/FriendProfileScreen.tsx': `export default function FriendProfileScreen({ navigation }: any) {
  return <View><Text style={styles.title}>A friend</Text><Button onPress={() => navigation.navigate('Home')} /></View>;
}`,
    });
    const map = findScreens(dir);
    expect(map.screens.map((screen) => screen.name)).toEqual(['Home']);
    expect(map.unlisted).toEqual([
      { name: 'FriendProfile', title: 'A friend', file: 'mobile/src/screens/FriendProfileScreen.tsx', component: 'FriendProfileScreen', links: ['Home'] },
      { name: 'Settings', title: 'Settings', file: 'mobile/src/screens/SettingsScreen.tsx', component: 'SettingsScreen', links: [] },
    ]);
  });

  it('says what it could not read instead of guessing', () => {
    expect(findScreens(project({})).problems).toEqual(['There is no mobile/src/navigation/RootNavigator.tsx']);
    const dir = project({
      'mobile/src/navigation/RootNavigator.tsx': navigator(`<Stack.Screen name={route} component={HomeScreen} /><Stack.Screen name="Gone" component={Missing} />`),
      'mobile/src/screens/HomeScreen.tsx': home,
    });
    const map = findScreens(dir);
    expect(map.problems).toEqual([
      'A screen in mobile/src/navigation/RootNavigator.tsx has no name written as a string: <Stack.Screen name={route} component={HomeScreen} />',
      "Gone: its component's file could not be found",
    ]);
    expect(map.screens).toEqual([{ name: 'Gone', title: 'Gone', file: null, component: 'Missing', links: [] }]);
  });
});
