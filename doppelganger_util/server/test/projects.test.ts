import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findScreens, repoRoot, templatesDir } from '@doppelganger/extractor';
import { linkHandoff, screenHandoff } from '../src/handoff';
import { createProjects, ProjectError, slugify } from '../src/projects';
import { addLink, addUnlisted, CodeError, createScreen, screenName } from '../src/screenCode';
import { createScreenService, ScreenError } from '../src/screens';
import { openDatabase } from '../src/store/db';

const template = path.join(templatesDir, 'project');
const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

function tempDir(prefix: string) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  cleanup.push(dir);
  return dir;
}

/** A projects folder in a temporary repo, with a copy of the to-do app's phone app for its package names. */
function setup() {
  const repo = tempDir('dg-repo-');
  const projectsDir = path.join(repo, 'projects');
  cpSync(path.join(repoRoot, 'projects', 'todo-app', 'mobile', 'package.json'), path.join(projectsDir, 'todo-app', 'mobile', 'package.json'));
  cpSync(path.join(repoRoot, 'projects', 'todo-app', 'mobile', 'app.json'), path.join(projectsDir, 'todo-app', 'mobile', 'app.json'));
  const db = openDatabase(':memory:');
  const installs: string[] = [];
  const projects = createProjects({ repoRoot: repo, projectsDir, templateDir: template, db, install: async (root) => void installs.push(root) });
  return { repo, projectsDir, db, projects, installs };
}

describe('projects', () => {
  it('finds each folder in projects/ with a phone app, and gives it a row named from its app', () => {
    const { projects, db } = setup();
    expect(projects.list()).toEqual([{ slug: 'todo-app', name: 'Todo', description: '', root: 'projects/todo-app', opened: null }]);
    expect(db.prepare('SELECT id, name FROM project').all()).toEqual([{ id: 'todo-app', name: 'Todo' }]);
  });

  it('makes a project from the template, filled in, and links its packages', async () => {
    const { projects, projectsDir, repo, installs } = setup();
    const made = await projects.create({ name: 'Habit tracker', description: 'Keep a streak "going"' });
    expect(made).toMatchObject({ slug: 'habit-tracker', name: 'Habit tracker', description: 'Keep a streak "going"', root: 'projects/habit-tracker' });
    const dir = path.join(projectsDir, 'habit-tracker');
    for (const pkg of ['mobile', 'server', 'shared']) {
      expect(JSON.parse(readFileSync(path.join(dir, pkg, 'package.json'), 'utf8')).name).toBe(`@habit-tracker/${pkg}`);
    }
    expect(JSON.parse(readFileSync(path.join(dir, 'mobile', 'app.json'), 'utf8')).expo).toMatchObject({ name: 'Habit tracker', slug: 'habit-tracker' });
    expect(readFileSync(path.join(dir, 'server', 'src', 'routes', 'healthRoutes.ts'), 'utf8')).toContain("from '@habit-tracker/shared'");
    expect(readFileSync(path.join(dir, 'README.md'), 'utf8')).toContain('Keep a streak \\"going\\"');
    expect(installs).toEqual([repo]);
    expect(findScreens(dir).screens).toMatchObject([{ name: 'Home', title: 'Home', file: 'mobile/src/screens/HomeScreen.tsx' }]);
    expect(projects.list().map((project) => project.slug)).toEqual(['habit-tracker', 'todo-app']);
  });

  it('gives a new project a folder and package names no other project has', async () => {
    const { projects } = setup();
    expect((await projects.create({ name: 'Habits' })).slug).toBe('habits');
    expect((await projects.create({ name: 'Habits!' })).slug).toBe('habits-2');
    // The to-do app's packages are @todo/..., so a project called Todo can't take that scope.
    expect((await projects.create({ name: 'Todo' })).slug).toBe('todo-2');
    await expect(projects.create({ name: '!!!' })).rejects.toThrow(ProjectError);
  });

  it('keeps what a project is for, and when it was opened, in the database', async () => {
    const { projects } = setup();
    projects.setDescription('todo-app', 'The toy app');
    projects.opened('todo-app');
    expect(projects.get('todo-app')).toMatchObject({ description: 'The toy app', opened: expect.any(String) });
    expect(() => projects.get('nope')).toThrow(ProjectError);
  });

  it('names folders and screens plainly', () => {
    expect(slugify('Habit tracker!')).toBe('habit-tracker');
    expect(screenName('Habit details')).toBe('HabitDetails');
    expect(screenName('settings screen')).toBe('Settings');
    expect(screenName('42')).toBeNull();
  });
});

/** A new project from the template, on its own. */
function templateProject() {
  const dir = tempDir('dg-project-');
  cpSync(template, dir, { recursive: true });
  return dir;
}

/** The to-do app's phone app, on its own, to write into. */
function todoCopy() {
  const dir = tempDir('dg-todo-');
  cpSync(path.join(repoRoot, 'projects', 'todo-app', 'mobile', 'src'), path.join(dir, 'mobile', 'src'), { recursive: true });
  return dir;
}

describe('writing screens and links from templates', () => {
  it('writes a screen and registers it in the navigator and its route names', () => {
    const dir = templateProject();
    const map = createScreen(dir, { name: 'HabitDetails', title: 'Habit details' });
    expect(map.screens.map((screen) => [screen.name, screen.title, screen.file])).toEqual([
      ['Home', 'Home', 'mobile/src/screens/HomeScreen.tsx'],
      ['HabitDetails', 'Habit details', 'mobile/src/screens/HabitDetailsScreen.tsx'],
    ]);
    const navigator = readFileSync(path.join(dir, 'mobile/src/navigation/RootNavigator.tsx'), 'utf8');
    expect(navigator).toContain("import HabitDetailsScreen from '../screens/HabitDetailsScreen';");
    expect(navigator).toContain(`      <Stack.Screen name="HabitDetails" component={HabitDetailsScreen} options={{ title: 'Habit details' }} />`);
    expect(readFileSync(path.join(dir, 'mobile/src/navigation/types.ts'), 'utf8')).toContain('HabitDetails: undefined;');
    expect(() => createScreen(dir, { name: 'HabitDetails', title: 'Again' })).toThrow(CodeError);
  });

  it('puts a new screen beside the one it is opened from, so it is there in the same state', () => {
    const dir = todoCopy();
    createScreen(dir, { name: 'Archive', title: 'Archive', beside: 'Todos' });
    const navigator = readFileSync(path.join(dir, 'mobile/src/navigation/RootNavigator.tsx'), 'utf8');
    // In the logged-in block, after Stats, and not next to Login, which sits alone in its branch.
    expect(navigator.indexOf('name="Archive"')).toBeGreaterThan(navigator.indexOf('name="Stats"'));
    expect(navigator.indexOf('name="Archive"')).toBeLessThan(navigator.indexOf('name="Login"'));
    expect(findScreens(dir).screens.map((screen) => screen.name)).toEqual(['Todos', 'Stats', 'Archive', 'Login']);
  });

  it('adds a link above the marker, or at the end of a screen that has none', () => {
    const dir = templateProject();
    createScreen(dir, { name: 'Settings', title: 'Settings' });
    addLink(dir, 'Home', 'Settings');
    expect(readFileSync(path.join(dir, 'mobile/src/screens/HomeScreen.tsx'), 'utf8')).toContain("navigation.navigate('Settings')");
    expect(() => addLink(dir, 'Home', 'Settings')).toThrow(/already opens/);

    const todo = todoCopy();
    createScreen(todo, { name: 'Archive', title: 'Archive', beside: 'Todos' });
    addLink(todo, 'Todos', 'Archive');
    const todos = readFileSync(path.join(todo, 'mobile/src/screens/TodoListScreen.tsx'), 'utf8');
    expect(todos).toContain("navigation.navigate('Archive')");
    expect(todos).toMatch(/import \{[^}]*Pressable[^}]*\} from 'react-native'/);
  });

  it("refuses a link from a screen that doesn't take navigation, and says why", () => {
    const dir = todoCopy();
    expect(() => addLink(dir, 'Stats', 'Todos')).toThrow(/doesn't take navigation/);
  });

  it('registers a screen file the navigator does not use, leaving its code as it is', () => {
    const dir = templateProject();
    const file = path.join(dir, 'mobile/src/screens/FriendScreen.tsx');
    const code = 'export function FriendScreen() {\n  return null;\n}\n';
    writeFileSync(file, code);
    expect(findScreens(dir).unlisted.map((screen) => screen.name)).toEqual(['Friend']);
    const map = addUnlisted(dir, 'Friend');
    expect(map.unlisted).toEqual([]);
    expect(map.screens.map((screen) => screen.name)).toEqual(['Home', 'Friend']);
    expect(readFileSync(file, 'utf8')).toBe(code);
    expect(readFileSync(path.join(dir, 'mobile/src/navigation/RootNavigator.tsx'), 'utf8')).toContain("import { FriendScreen } from '../screens/FriendScreen';");
  });
});

describe("Build's screens (proposed, built and gone) and recorded links", () => {
  function service() {
    const dir = templateProject();
    const db = openDatabase(':memory:');
    return { dir, db, screens: createScreenService({ db, project: 'habits', projectDir: dir }) };
  }

  it('starts from the code: what the navigator registers is built', () => {
    const { screens } = service();
    expect(screens.view()).toMatchObject({ screens: [{ name: 'Home', status: 'built', file: 'mobile/src/screens/HomeScreen.tsx', descriptionFrom: 'none' }], links: [] });
  });

  it('keeps a drawn screen as proposed and records its link, writing no code', () => {
    const { screens, dir } = service();
    screens.propose({ title: 'Habit details', description: 'One habit and its streak', from: 'Home' });
    expect(existsSync(path.join(dir, 'mobile/src/screens/HabitDetailsScreen.tsx'))).toBe(false);
    expect(screens.view()).toMatchObject({
      screens: [{ name: 'Home', status: 'built', links: ['HabitDetails'] }, { name: 'HabitDetails', title: 'Habit details', status: 'proposed', file: null, description: 'One habit and its streak', descriptionFrom: 'person' }],
      links: [{ from: 'Home', to: 'HabitDetails' }],
    });
    expect(() => screens.propose({ title: 'Habit details' })).toThrow(ScreenError);
    expect(() => screens.proposeLink('Home', 'HabitDetails')).toThrow(/already recorded/);
  });

  it('marks a proposed screen built once the code has it, and gone once it leaves; links stay as recorded', () => {
    const { screens, dir } = service();
    screens.propose({ title: 'Habit details', from: 'Home' });
    createScreen(dir, { name: 'HabitDetails', title: 'Habit details', beside: 'Home' });
    addLink(dir, 'Home', 'HabitDetails');
    screens.reconcile();
    expect(screens.view().screens.map((screen) => [screen.name, screen.status])).toEqual([['Home', 'built'], ['HabitDetails', 'built']]);
    expect(screens.view().links).toEqual([{ from: 'Home', to: 'HabitDetails' }]);

    rmSync(path.join(dir, 'mobile/src/screens/HabitDetailsScreen.tsx'));
    const navigator = path.join(dir, 'mobile/src/navigation/RootNavigator.tsx');
    writeFileSync(navigator, readFileSync(navigator, 'utf8').replace(/\n.*HabitDetails.*/g, ''));
    screens.reconcile();
    expect(screens.view().screens.map((screen) => [screen.name, screen.status])).toEqual([['Home', 'built'], ['HabitDetails', 'gone']]);
    screens.forget('HabitDetails');
    expect(screens.view()).toMatchObject({ screens: [{ name: 'Home' }], links: [] });
  });

  it("reads no links from the code: the to-do app's Stats button and sign-in leave none", () => {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'todo-app', projectDir: todoCopy() });
    expect(screens.view().screens.map((screen) => screen.name)).toEqual(['Todos', 'Stats', 'Login']);
    expect(screens.view().links).toEqual([]);
    screens.proposeLink('Login', 'Todos');
    expect(screens.view().links).toEqual([{ from: 'Login', to: 'Todos' }]);
    screens.cancelLink('Login', 'Todos');
    expect(screens.view().links).toEqual([]);
  });

  it("keeps a person's description: the agent's never replaces it", () => {
    const { screens } = service();
    expect(screens.describe('Home', 'Where you start', 'generated')).toMatchObject({ description: 'Where you start', descriptionFrom: 'generated' });
    expect(screens.describe('Home', 'Your habits today', 'person')).toMatchObject({ descriptionFrom: 'person' });
    expect(() => screens.describe('Home', 'Something else', 'generated')).toThrow(/A person wrote what Home is for/);
    expect(screens.describe('Home', '', 'person')).toMatchObject({ description: '', descriptionFrom: 'none' });
  });

  it('renames and takes back only what is proposed; built screens change in code', () => {
    const { screens } = service();
    screens.propose({ title: 'Stats', from: 'Home' });
    expect(screens.rename('Stats', 'Your stats')).toMatchObject({ name: 'Stats', title: 'Your stats' });
    expect(() => screens.rename('Home', 'Start')).toThrow(/ask the agent/);
    expect(() => screens.cancel('Home')).toThrow(ScreenError);
    screens.cancel('Stats');
    expect(screens.view()).toMatchObject({ screens: [{ name: 'Home' }], links: [] });
  });

  it("keeps each project's screens apart", () => {
    const db = openDatabase(':memory:');
    const one = createScreenService({ db, project: 'one', projectDir: templateProject() });
    const two = createScreenService({ db, project: 'two', projectDir: templateProject() });
    one.propose({ title: 'Stats' });
    expect(two.view().screens.map((screen) => screen.name)).toEqual(['Home']);
  });
});

describe("Build's data: items, storage, needs and provides, and wires", () => {
  function loginStory() {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'todo-app', projectDir: todoCopy() });
    screens.addStorage({ title: 'Device storage', kind: 'device' });
    screens.proposeItem({ name: 'Session', kind: 'app', description: "the signed-in user's token" });
    screens.proposeItem({ name: 'User profile', kind: 'server' });
    screens.addUse('Login', 'Session', 'provides');
    screens.wire('Session', 'Login', 'DeviceStorage');
    screens.addUse('DeviceStorage', 'Session', 'provides');
    screens.wire('Session', 'DeviceStorage', 'Todos');
    screens.addUse('Todos', 'User profile', 'needs');
    return { db, screens };
  }

  it('records the login story: Login keeps a session on the device, and My todos reads it back', () => {
    const { screens } = loginStory();
    const map = screens.view();
    expect(map.data).toEqual([
      { name: 'Session', kind: 'app', description: "the signed-in user's token" },
      { name: 'User profile', kind: 'server', description: '' },
    ]);
    expect(map.storage).toEqual([{ name: 'DeviceStorage', title: 'Device storage', kind: 'device', description: '', needs: ['Session'], provides: ['Session'] }]);
    expect(map.screens.find((screen) => screen.name === 'Login')).toMatchObject({ needs: [], provides: ['Session'] });
    // Wiring to My todos gave it the need, as dropping a wire on it by hand does.
    expect(map.screens.find((screen) => screen.name === 'Todos')).toMatchObject({ needs: ['Session', 'User profile'], provides: [] });
    expect(map.wires).toEqual([
      { item: 'Session', from: 'Login', to: 'DeviceStorage' },
      { item: 'Session', from: 'DeviceStorage', to: 'Todos' },
    ]);
  });

  it('refuses a wire from a node that does not provide the item, and names that clash with screens', () => {
    const { screens } = loginStory();
    expect(() => screens.wire('User profile', 'Login', 'Todos')).toThrow(/doesn't provide User profile/);
    expect(() => screens.wire('Session', 'Login', 'DeviceStorage')).toThrow(/already provides/);
    expect(() => screens.wire('Session', 'Login', 'Login')).toThrow(/itself/);
    expect(() => screens.addUse('Nowhere', 'Session', 'needs')).toThrow(/No screen or storage called Nowhere/);
    expect(() => screens.addStorage({ title: 'Stats', kind: 'app' })).toThrow(/There is a screen called Stats/);
    expect(() => screens.propose({ title: 'Device storage' })).toThrow(/There is storage called DeviceStorage/);
    expect(() => screens.proposeItem({ name: 'Token', kind: 'cookie' })).toThrow(/kind must be one of link, app, server/);
  });

  it('carries a renamed item through its uses and wires, and removing it takes them away', () => {
    const { screens } = loginStory();
    screens.updateItem('Session', { name: 'Auth session', kind: 'app' });
    const map = screens.view();
    expect(map.screens.find((screen) => screen.name === 'Login')?.provides).toEqual(['Auth session']);
    expect(map.wires.map((wire) => wire.item)).toEqual(['Auth session', 'Auth session']);
    screens.removeItem('Auth session');
    expect(screens.view()).toMatchObject({ data: [{ name: 'User profile' }], wires: [] });
    expect(screens.view().storage[0]).toMatchObject({ needs: [], provides: [] });
  });

  it('taking back a provide drops its wires, and taking back storage drops all of its records', () => {
    const { screens } = loginStory();
    screens.removeUse('Login', 'Session', 'provides');
    expect(screens.view().wires).toEqual([{ item: 'Session', from: 'DeviceStorage', to: 'Todos' }]);
    screens.removeStorage('DeviceStorage');
    expect(screens.view()).toMatchObject({ storage: [], wires: [] });
    // My todos still needs the session; nothing provides it now.
    expect(screens.view().screens.find((screen) => screen.name === 'Todos')?.needs).toEqual(['Session', 'User profile']);
  });

  it("drops a screen's data records when it is taken back or let go", () => {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'habits', projectDir: templateProject() });
    screens.propose({ title: 'Habit details', from: 'Home' });
    screens.proposeItem({ name: 'Habit ID', kind: 'link' });
    screens.addUse('Home', 'Habit ID', 'provides');
    screens.wire('Habit ID', 'Home', 'HabitDetails');
    screens.cancel('HabitDetails');
    expect(screens.view().wires).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM data_use WHERE node = 'HabitDetails'").get()).toEqual({ n: 0 });
  });

  it("keeps each project's data apart", () => {
    const db = openDatabase(':memory:');
    const one = createScreenService({ db, project: 'one', projectDir: templateProject() });
    const two = createScreenService({ db, project: 'two', projectDir: templateProject() });
    one.proposeItem({ name: 'Session', kind: 'app' });
    expect(two.view().data).toEqual([]);
    expect(two.proposeItem({ name: 'Session', kind: 'server' })).toMatchObject({ kind: 'server' });
  });

  it('tells the agent what a screen needs and provides, where each comes from, and to record what it builds', () => {
    const { screens } = loginStory();
    const message = screenHandoff('To-do app', screens.view(), screens.screen('Todos')!);
    expect(message).toContain("Data it needs: Session (kept app-wide: the signed-in user's token), from Device storage; User profile (loaded from the server), which nothing provides yet.");
    expect(message).toContain('No data is recorded as provided yet.');
    expect(message).toContain('wire_data');
  });
});

describe('the message that hands a proposed screen to the agent', () => {
  const db = openDatabase(':memory:');
  const screens = createScreenService({ db, project: 'habits', projectDir: templateProject() });
  screens.propose({ title: 'Habit details', description: 'One habit and its streak', from: 'Home' });

  it('says what to build, under which route name, what it is for, and what to do first', () => {
    const message = screenHandoff('Habits', screens.view(), screens.screen('HabitDetails')!);
    expect(message).toContain('Build the proposed screen "Habit details" in Habits.');
    expect(message).toContain('Route name: HabitDetails. Register it under exactly this name in mobile/src/navigation/RootNavigator.tsx');
    expect(message).toContain('One habit and its streak (written by the person, so it is the requirement)');
    expect(message).toContain('Home (Home) opens Habit details (HabitDetails)');
    expect(message).toContain('set_scope');
    expect(message).toContain('wait for me to approve');
  });

  it('for a link between built screens, names both ends', () => {
    const home = screens.screen('Home')!;
    expect(linkHandoff('Habits', screens.view(), home, { ...home, name: 'Settings', title: 'Settings' })).toContain(
      `a button on "Home" (Home) that opens "Settings" (Settings), with navigation.navigate('Settings')`,
    );
  });
});
