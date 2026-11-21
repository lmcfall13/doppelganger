import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { templatesDir } from '@doppelganger/extractor';
import { AppError, createBuiltApps, LINKS_MARKER, screenName, slugify, type AppInfo } from '../src/builtApps';

const example: AppInfo = { slug: 'todo-app', name: 'To-do app', description: '', root: 'examples/todo-app', kind: 'example' };

function apps() {
  const repoRoot = mkdtempSync(path.join(tmpdir(), 'dg-apps-'));
  return { repoRoot, built: createBuiltApps({ repoRoot, appsDir: path.join(repoRoot, 'apps'), templateDir: path.join(templatesDir, 'expo-app'), example }) };
}

describe('apps built in Doppelganger', () => {
  it('makes a folder from the template, with the first screens it was given', () => {
    const { repoRoot, built } = apps();
    const app = built.create({ name: 'Habit tracker', description: 'Daily streaks', screens: ['Today', 'Habit details'] });

    expect(app).toMatchObject({ slug: 'habit-tracker', name: 'Habit tracker', description: 'Daily streaks', root: 'apps/habit-tracker', kind: 'built' });
    expect(JSON.parse(readFileSync(path.join(repoRoot, 'apps/habit-tracker/package.json'), 'utf8')).name).toBe('@apps/habit-tracker');
    expect(built.screens('habit-tracker')).toMatchObject({
      screens: [
        { name: 'Today', title: 'Today', file: 'src/screens/TodayScreen.tsx', links: [] },
        { name: 'HabitDetails', title: 'Habit details', file: 'src/screens/HabitDetailsScreen.tsx', links: [] },
      ],
      problems: [],
    });
    expect(built.list().map((each) => each.slug)).toEqual(['todo-app', 'habit-tracker']);
    const registry = readFileSync(path.join(repoRoot, 'apps/habit-tracker/src/screens/index.ts'), 'utf8');
    expect(registry).toContain("import { HabitDetailsScreen } from './HabitDetailsScreen';");
    expect(registry).toContain("  { name: 'HabitDetails', title: 'Habit details', component: HabitDetailsScreen }");
  });

  it('starts with a Home screen when given none', () => {
    const { built } = apps();
    built.create({ name: 'Reading log' });
    expect(built.screens('reading-log').screens.map((screen) => screen.name)).toEqual(['Home']);
  });

  it('writes a link as a button that navigates, and reads it back from the code', () => {
    const { repoRoot, built } = apps();
    built.create({ name: 'Groceries', screens: ['List', 'Add item'] });
    const map = built.addLink('groceries', 'List', 'AddItem');

    expect(map.screens[0].links).toEqual(['AddItem']);
    const code = readFileSync(path.join(repoRoot, 'apps/groceries/src/screens/ListScreen.tsx'), 'utf8');
    expect(code).toContain("onPress={() => navigation.navigate('AddItem')}");
    expect(code).toContain(LINKS_MARKER);
  });

  it('refuses what it cannot do, instead of guessing', () => {
    const { repoRoot, built } = apps();
    built.create({ name: 'Groceries', screens: ['List', 'Add item'] });
    const status = (fn: () => unknown) => {
      try {
        fn();
      } catch (error) {
        return error instanceof AppError ? error.status : 'other';
      }
      return 'no error';
    };

    expect(status(() => built.create({ name: 'Groceries' }))).toBe(409);
    expect(status(() => built.create({ name: '!!!' }))).toBe(400);
    expect(status(() => built.addScreen('groceries', 'List'))).toBe(409);
    expect(status(() => built.addLink('groceries', 'List', 'List'))).toBe(400);
    expect(status(() => built.addScreen('todo-app', 'Stats'))).toBe(400);

    // Someone edited the screen and removed the line links go above.
    const file = path.join(repoRoot, 'apps/groceries/src/screens/ListScreen.tsx');
    writeFileSync(file, readFileSync(file, 'utf8').replace(LINKS_MARKER, ''));
    expect(status(() => built.addLink('groceries', 'List', 'AddItem'))).toBe(409);
  });
});

describe('the apps folder, outside the repo', () => {
  function outside() {
    const base = mkdtempSync(path.join(tmpdir(), 'dg-outside-'));
    const repoRoot = path.join(base, 'doppelganger');
    const appsDir = path.join(base, 'doppelganger-apps');
    mkdirSync(repoRoot);
    const installs: string[] = [];
    // Stands in for npm install: puts Expo and each app's workspace link where npm would.
    const install = async (dir: string) => {
      installs.push(dir);
      mkdirSync(path.join(dir, 'node_modules', 'expo'), { recursive: true });
      writeFileSync(path.join(dir, 'node_modules', 'expo', 'package.json'), '{}');
      for (const slug of readdirSync(dir).filter((name) => existsSync(path.join(dir, name, 'app.json')))) {
        mkdirSync(path.join(dir, 'node_modules', '@apps', slug), { recursive: true });
      }
    };
    const built = createBuiltApps({ repoRoot, appsDir, install, templateDir: path.join(templatesDir, 'expo-app'), example });
    return { repoRoot, appsDir, installs, built };
  }

  it('makes the app beside the repo, never inside it', () => {
    const { repoRoot, appsDir, built } = outside();
    const app = built.create({ name: 'Groceries', screens: ['List'] });

    expect(app.root).toBe('../doppelganger-apps/groceries');
    expect(existsSync(path.join(appsDir, 'groceries', 'src/screens/ListScreen.tsx'))).toBe(true);
    expect(existsSync(path.join(repoRoot, 'apps'))).toBe(false);
    expect(JSON.parse(readFileSync(path.join(appsDir, 'package.json'), 'utf8')).workspaces).toEqual(['*']);
    expect(built.list().map((each) => each.slug)).toEqual(['todo-app', 'groceries']);
  });

  it('installs packages once for a new app, and not again once it is linked', async () => {
    const { appsDir, installs, built } = outside();
    built.create({ name: 'Groceries', screens: ['List'] });
    await built.install('groceries');
    await built.install('groceries');
    expect(installs).toEqual([appsDir]);

    built.create({ name: 'Habits', screens: ['Today'] });
    await built.install('habits');
    expect(installs).toHaveLength(2);
  });
});

describe('screen files the registry does not list', () => {
  const handWritten = `import { Text, View } from 'react-native';
import type { ScreenProps } from '../navigation';

export function FriendProfileScreen({ navigation }: ScreenProps) {
  return (
    <View>
      <Text style={styles.title}>Friend profile</Text>
      <Text onPress={() => navigation.navigate('Home')}>Home</Text>
    </View>
  );
}
`;

  it('are found, with the title from their heading and the links in their code', () => {
    const { repoRoot, built } = apps();
    built.create({ name: 'Groceries', screens: ['Home'] });
    writeFileSync(path.join(repoRoot, 'apps/groceries/src/screens/FriendProfileScreen.tsx'), handWritten);
    writeFileSync(path.join(repoRoot, 'apps/groceries/src/screens/helpers.tsx'), 'export const shout = (s: string) => s.toUpperCase();\n');

    const map = built.screens('groceries');
    expect(map.screens.map((s) => s.name)).toEqual(['Home']);
    expect(map.unlisted).toEqual([
      { name: 'FriendProfile', title: 'Friend profile', file: 'src/screens/FriendProfileScreen.tsx', component: 'FriendProfileScreen', links: ['Home'] },
    ]);
  });

  it('can be added to the app, leaving their code as it is', () => {
    const { repoRoot, built } = apps();
    built.create({ name: 'Groceries', screens: ['Home'] });
    const file = path.join(repoRoot, 'apps/groceries/src/screens/FriendProfileScreen.tsx');
    writeFileSync(file, handWritten);

    const map = built.addUnlisted('groceries', 'FriendProfile');
    expect(map.unlisted).toEqual([]);
    expect(map.screens.at(-1)).toMatchObject({ name: 'FriendProfile', title: 'Friend profile', file: 'src/screens/FriendProfileScreen.tsx', links: ['Home'] });
    expect(readFileSync(file, 'utf8')).toBe(handWritten);
    expect(() => built.addUnlisted('groceries', 'FriendProfile')).toThrow(expect.objectContaining({ status: 404 }));
  });
});

describe('names', () => {
  it('turns what a person typed into a folder and a route name', () => {
    expect(slugify('  Habit Tracker!  ')).toBe('habit-tracker');
    expect(screenName('habit details')).toBe('HabitDetails');
    expect(screenName('2nd step')).toBeNull();
  });
});
