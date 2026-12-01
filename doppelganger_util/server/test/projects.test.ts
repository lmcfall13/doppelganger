import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findScreens, repoRoot, templatesDir, todoFixture } from '@doppelganger/extractor';
import { briefHandoff, linkHandoff, navigationHandoff, notesHandoff, screenHandoff, testHandoff } from '../src/handoff';
import { fakeRoutes, sameRoute } from '../src/briefs';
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
  cpSync(path.join(repoRoot, todoFixture.root, 'mobile', 'package.json'), path.join(projectsDir, 'todo-app', 'mobile', 'package.json'));
  cpSync(path.join(repoRoot, todoFixture.root, 'mobile', 'app.json'), path.join(projectsDir, 'todo-app', 'mobile', 'app.json'));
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

  it('makes a project from the template, filled in, and installs it in its own folder', async () => {
    const { projects, projectsDir, installs } = setup();
    const made = await projects.create({ name: 'Habit tracker', description: 'Keep a streak "going"' });
    expect(made).toMatchObject({ slug: 'habit-tracker', name: 'Habit tracker', description: 'Keep a streak "going"', root: 'projects/habit-tracker' });
    const dir = path.join(projectsDir, 'habit-tracker');
    for (const pkg of ['mobile', 'server', 'shared']) {
      expect(JSON.parse(readFileSync(path.join(dir, pkg, 'package.json'), 'utf8')).name).toBe(`@habit-tracker/${pkg}`);
    }
    expect(JSON.parse(readFileSync(path.join(dir, 'mobile', 'app.json'), 'utf8')).expo).toMatchObject({ name: 'Habit tracker', slug: 'habit-tracker' });
    expect(readFileSync(path.join(dir, 'server', 'src', 'routes', 'healthRoutes.ts'), 'utf8')).toContain("from '@habit-tracker/shared'");
    expect(readFileSync(path.join(dir, 'README.md'), 'utf8')).toContain('Keep a streak \\"going\\"');
    // It has its own install, with its own packages as its workspaces: it is not part of the repo's.
    expect(installs).toEqual([dir]);
    expect(JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))).toMatchObject({ name: 'habit-tracker', workspaces: ['shared', 'server', 'mobile'], scripts: { server: 'npm run dev -w @habit-tracker/server' } });
    // And its own adapter scripts, copied with the rest of the template.
    const adapters = (JSON.parse(readFileSync(path.join(dir, '.doppelganger', 'adapters.json'), 'utf8')) as { adapters: { type: string; entry?: string }[] }).adapters;
    expect(adapters.find((item) => item.type === 'graph')?.entry).toBe('adapters/graph.mjs');
    for (const item of adapters) if (item.entry) expect(existsSync(path.join(dir, '.doppelganger', item.entry))).toBe(true);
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

/** The to-do app's phone app, as frozen for the tests (todoFixture), on its own, to write into. */
function todoCopy() {
  const dir = tempDir('dg-todo-');
  cpSync(path.join(repoRoot, todoFixture.root, 'mobile', 'src'), path.join(dir, 'mobile', 'src'), { recursive: true });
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
    expect(screens.view().links).toEqual([{ from: 'Home', to: 'HabitDetails', how: '', suggested: false }]);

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
    expect(screens.view().links).toEqual([{ from: 'Login', to: 'Todos', how: '', suggested: false }]);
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

describe("Build's data: items, needs and provides, and wires between screens", () => {
  function loginStory() {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'todo-app', projectDir: todoCopy() });
    screens.proposeItem({ name: 'Session', kind: 'app', description: "the signed-in user's token" });
    screens.proposeItem({ name: 'User profile', kind: 'server' });
    screens.addUse('Login', 'Session', 'provides');
    screens.wire('Session', 'Login', 'Todos');
    screens.wire('Session', 'Login', 'Stats');
    screens.addUse('Todos', 'User profile', 'needs');
    return { db, screens };
  }

  it('records the login story: Log in provides the session that My todos and Stats need', () => {
    const { screens } = loginStory();
    const map = screens.view();
    expect(map.data).toEqual([
      { name: 'Session', kind: 'app', description: "the signed-in user's token", area: null, condition: '' },
      { name: 'User profile', kind: 'server', description: '', area: null, condition: '' },
    ]);
    expect(map.screens.find((screen) => screen.name === 'Login')).toMatchObject({ needs: [], provides: ['Session'] });
    // Wiring to My todos gave it the need, as dropping a wire on it by hand does.
    expect(map.screens.find((screen) => screen.name === 'Todos')).toMatchObject({ needs: ['Session', 'User profile'], provides: [] });
    expect(map.wires).toEqual([
      { item: 'Session', from: 'Login', to: 'Todos' },
      { item: 'Session', from: 'Login', to: 'Stats' },
    ]);
    expect(map).not.toHaveProperty('storage');
  });

  it('refuses a wire from a screen that does not provide the item, and unknown screens or kinds', () => {
    const { screens } = loginStory();
    expect(() => screens.wire('User profile', 'Login', 'Todos')).toThrow(/doesn't provide User profile/);
    expect(() => screens.wire('Session', 'Login', 'Todos')).toThrow(/already provides/);
    expect(() => screens.wire('Session', 'Login', 'Login')).toThrow(/itself/);
    expect(() => screens.addUse('Nowhere', 'Session', 'needs')).toThrow(/No screen called Nowhere/);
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
  });

  it('taking back a provide drops its wires, and the screens that needed it still do', () => {
    const { screens } = loginStory();
    screens.removeUse('Login', 'Session', 'provides');
    expect(screens.view().wires).toEqual([]);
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

  it('makes an app-wide item a gate, and names the gate in the hand-off of a screen behind it (0038)', () => {
    const { screens } = loginStory();
    expect(screens.updateItem('Session', { area: 'gate', condition: 'signed in' })).toMatchObject({ area: 'gate', condition: 'signed in' });
    const message = screenHandoff('To-do app', screens.view(), screens.screen('Todos')!);
    expect(message).toContain('It sits behind the gate "signed in" (Session, set by Log in). It must not be reachable unless the gate holds.');
    expect(screenHandoff('To-do app', screens.view(), screens.screen('Login')!)).not.toContain('behind the gate');
    // A new kind or description keeps the area; 'none' takes it away, with its condition.
    expect(screens.updateItem('Session', { description: 'the token' })).toMatchObject({ area: 'gate', condition: 'signed in' });
    expect(screens.updateItem('Session', { area: 'none' })).toMatchObject({ area: null, condition: '' });
    expect(screens.proposeItem({ name: 'Workspace', kind: 'server', area: 'scope', condition: 'a workspace is chosen' })).toMatchObject({ area: 'scope' });
  });

  it('refuses an area on an item passed along a link, an area with no condition, and unknown areas', () => {
    const { screens } = loginStory();
    expect(() => screens.proposeItem({ name: 'Todo ID', kind: 'link', area: 'scope', condition: 'a todo is open' })).toThrow(/can’t mark an area/);
    expect(() => screens.updateItem('Session', { area: 'gate' })).toThrow(/Say what must be true/);
    expect(() => screens.updateItem('Session', { area: 'wall', condition: 'x' })).toThrow(/area must be one of gate, scope/);
    screens.updateItem('Session', { area: 'gate', condition: 'signed in' });
    expect(() => screens.updateItem('Session', { kind: 'link' })).toThrow(/can’t mark an area/);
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
    expect(message).toContain("Data it needs: Session (kept app-wide: the signed-in user's token), from Log in; User profile (loaded from the server), which nothing provides yet.");
    expect(message).toContain('No data is recorded as provided yet.');
    expect(message).toContain('wire_data');
  });
});

describe("Build's annotations: boxes, comments and sketches drawn on a screen", () => {
  function service() {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'habits', projectDir: templateProject() });
    screens.propose({ title: 'Habit details' });
    return screens;
  }
  const status = (work: () => unknown) => {
    try {
      work();
    } catch (error) {
      return error instanceof ScreenError ? error.status : 'other';
    }
    return 'no error';
  };

  it('keeps each kind on its screen, as fractions of the screen, with the person as author', () => {
    const screens = service();
    const box = screens.annotate({ screen: 'Home', kind: 'box', x: 0.1, y: 0.8, w: 0.8, h: 0.1, text: 'A big Add button here' });
    const pin = screens.annotate({ screen: 'Home', kind: 'comment', x: 0.5, y: 0.2, text: 'Show the streak' });
    const sketch = screens.annotate({ screen: 'Home', kind: 'sketch', points: [{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.5 }, { x: 0.4, y: 0.9 }] });
    expect(box).toMatchObject({ id: 'a1', kind: 'box', x: 0.1, y: 0.8, w: 0.8, h: 0.1, author: 'person', status: 'open' });
    expect(pin).toMatchObject({ id: 'a2', kind: 'comment', w: 0, h: 0, text: 'Show the streak' });
    expect(sketch).toMatchObject({ kind: 'sketch', x: 0.2, y: 0.3, points: [{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.5 }, { x: 0.4, y: 0.9 }] });
    expect(sketch.w).toBeCloseTo(0.4);
    expect(sketch.h).toBeCloseTo(0.6);
    expect(screens.view().annotations.map((note) => note.id)).toEqual(['a1', 'a2', 'a3']);
  });

  it('turns down what makes no sense', () => {
    const screens = service();
    expect(status(() => screens.annotate({ screen: 'Nowhere', kind: 'comment', x: 0, y: 0, text: 'Hi' }))).toBe(404);
    expect(status(() => screens.annotate({ screen: 'Home', kind: 'arrow', x: 0, y: 0 }))).toBe(400);
    expect(status(() => screens.annotate({ screen: 'Home', kind: 'comment', x: 0.5, y: 0.5, text: '  ' }))).toBe(400);
    expect(status(() => screens.annotate({ screen: 'Home', kind: 'box', x: 0.5, y: 0.5, w: 0, h: 0.2 }))).toBe(400);
    expect(status(() => screens.annotate({ screen: 'Home', kind: 'sketch', points: [{ x: 0.5, y: 0.5 }] }))).toBe(400);
  });

  it('lets the agent mark one addressed and reply, but only a person resolves it or changes their words', () => {
    const screens = service();
    const note = screens.annotate({ screen: 'Home', kind: 'comment', x: 0.5, y: 0.2, text: 'Show the streak' });
    expect(screens.updateAnnotation(note.id, { status: 'addressed', reply: 'Added a streak line', from: 'agent' })).toMatchObject({ status: 'addressed', reply: 'Added a streak line', text: 'Show the streak' });
    expect(status(() => screens.updateAnnotation(note.id, { status: 'resolved', from: 'agent' }))).toBe(409);
    expect(status(() => screens.updateAnnotation(note.id, { text: 'Something else', from: 'agent' }))).toBe(409);
    expect(status(() => screens.removeAnnotation(note.id, 'agent'))).toBe(409);
    expect(screens.updateAnnotation(note.id, { status: 'resolved' })).toMatchObject({ status: 'resolved' });

    const mine = screens.annotate({ screen: 'Home', kind: 'comment', x: 0.1, y: 0.1, text: 'Is this the list?', from: 'agent' });
    screens.removeAnnotation(mine.id, 'agent');
    expect(screens.view().annotations.map((each) => each.id)).toEqual([note.id]);
  });

  it("goes with its screen when the screen is taken back", () => {
    const screens = service();
    screens.annotate({ screen: 'HabitDetails', kind: 'comment', x: 0.5, y: 0.5, text: 'Show the streak' });
    screens.cancel('HabitDetails');
    expect(screens.view().annotations).toEqual([]);
  });

  it('is in the message that hands the screen to the agent, open ones only', () => {
    const screens = service();
    screens.annotate({ screen: 'HabitDetails', kind: 'box', x: 0.1, y: 0.8, w: 0.8, h: 0.1, text: 'A big Add button here' });
    const done = screens.annotate({ screen: 'HabitDetails', kind: 'comment', x: 0.5, y: 0.2, text: 'Old note' });
    screens.updateAnnotation(done.id, { status: 'resolved' });
    const message = screenHandoff('Habits', screens.view(), screens.screen('HabitDetails')!);
    expect(message).toContain('a1, a box at 10% across, 80% down, 80% wide and 10% tall: A big Add button here');
    expect(message).not.toContain('Old note');

    screens.annotate({ screen: 'Home', kind: 'comment', x: 0.5, y: 0.25, text: 'Show the streak' });
    const notes = notesHandoff('Habits', screens.view(), screens.screen('Home')!);
    expect(notes).toContain('Change the built screen "Home" (Home) in Habits, as the annotations drawn on it ask.');
    expect(notes).toContain('a comment at 50% across, 25% down: Show the streak');
    expect(notes).toContain('mark_annotation_addressed');
    // Annotations are design requests: the frontend first, on fakes (0040).
    expect(notes).toContain('Change the frontend only');
    expect(notes).not.toContain('propose them with propose');
  });
});

describe('the message that hands a proposed screen to the agent', () => {
  const db = openDatabase(':memory:');
  const screens = createScreenService({ db, project: 'habits', projectDir: templateProject() });
  screens.propose({ title: 'Habit details', description: 'One habit and its streak', from: 'Home' });

  it('asks the Design agent to design it, on the frontend only, under which route name and what it is for (0040)', () => {
    const message = screenHandoff('Habits', screens.view(), screens.screen('HabitDetails')!);
    expect(message).toContain('Design the proposed screen "Habit details" in Habits.');
    expect(message).toContain('Route name: HabitDetails. Register it under exactly this name in mobile/src/navigation/RootNavigator.tsx');
    expect(message).toContain('One habit and its streak (written by the person, so it is the requirement)');
    expect(message).toContain('Home (Home) opens Habit details (HabitDetails)');
    expect(message).toContain('mobile-design');
    expect(message).toContain('mobile/src/api/fake.ts');
    expect(message).toContain('draft_brief');
    // The server side waits for the Build agent, from a brief.
    expect(message).not.toContain('propose them with propose');
    expect(message).not.toContain('set_scope');
  });

  it('for a link between built screens, names both ends', () => {
    const home = screens.screen('Home')!;
    expect(linkHandoff('Habits', screens.view(), home, { ...home, name: 'Settings', title: 'Settings' })).toContain(
      `a button on "Home" (Home) that opens "Settings" (Settings), with navigation.navigate('Settings')`,
    );
  });
});

describe("a screen's design notes, for the Design agent", () => {
  function service() {
    const db = openDatabase(':memory:');
    return createScreenService({ db, project: 'habits', projectDir: templateProject() });
  }

  it('are kept apart from what the screen is for, and can be changed or cleared', () => {
    const screens = service();
    const drawn = screens.propose({ title: 'Habit details', description: 'One habit and its streak', designNotes: ' Calm, lots of space, one big Done button ' });
    expect(drawn).toMatchObject({ description: 'One habit and its streak', designNotes: 'Calm, lots of space, one big Done button' });
    expect(screens.setDesignNotes('HabitDetails', 'Use the habit colour as the background').designNotes).toBe('Use the habit colour as the background');
    expect(screens.screen('HabitDetails')?.description).toBe('One habit and its streak');
    expect(screens.setDesignNotes('HabitDetails', '  ').designNotes).toBe('');
    expect(() => screens.setDesignNotes('Nowhere', 'x')).toThrow(/No screen called Nowhere/);
  });

  it('go to the Design agent with the screen, and with its annotations', () => {
    const screens = service();
    screens.propose({ title: 'Habit details', designNotes: 'Calm, one big Done button' });
    expect(screenHandoff('Habits', screens.view(), screens.screen('HabitDetails')!)).toContain(
      '- Design notes from the person (follow them, and ask before going against one): Calm, one big Done button',
    );
    screens.annotate({ screen: 'HabitDetails', kind: 'comment', x: 0.5, y: 0.5, text: 'Bigger' });
    expect(notesHandoff('Habits', screens.view(), screens.screen('HabitDetails')!)).toContain('Design notes from the person');
    screens.propose({ title: 'Settings' });
    expect(screenHandoff('Habits', screens.view(), screens.screen('Settings')!)).not.toContain('Design notes');
  });
});

describe('where a screen is opened from: several screens, and links the Design agent suggests', () => {
  function service() {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'habits', projectDir: templateProject() });
    screens.propose({ title: 'Habit details', description: 'One habit and its streak' });
    screens.propose({ title: 'Friends' });
    return screens;
  }
  const linkOf = (screens: ReturnType<typeof service>, from: string, to: string) => screens.view().links.find((link) => link.from === from && link.to === to);

  it('records a link from each screen that opens it, with how', () => {
    const screens = service();
    screens.proposeLink('Home', 'HabitDetails', ' a row for each habit ');
    screens.proposeLink('Friends', 'HabitDetails');
    expect(screens.view().links).toEqual([
      { from: 'Home', to: 'HabitDetails', how: 'a row for each habit', suggested: false },
      { from: 'Friends', to: 'HabitDetails', how: '', suggested: false },
    ]);
  });

  it("keeps the Design agent's links as suggestions until the person accepts them", () => {
    const screens = service();
    expect(screens.suggestLink('Home', 'HabitDetails', 'a row for each habit')).toEqual({ from: 'Home', to: 'HabitDetails', how: 'a row for each habit', suggested: true });
    expect(screens.describeLink('Home', 'HabitDetails', 'a card for each habit').how).toBe('a card for each habit');
    expect(screens.acceptLink('Home', 'HabitDetails')).toEqual({ from: 'Home', to: 'HabitDetails', how: 'a card for each habit', suggested: false });
    // Drawing the same link by hand accepts a suggestion too.
    screens.suggestLink('Friends', 'HabitDetails', "a tap on a friend's habit");
    screens.proposeLink('Friends', 'HabitDetails');
    expect(linkOf(screens, 'Friends', 'HabitDetails')?.suggested).toBe(false);
    // Dismissing is removing it.
    screens.suggestLink('Home', 'Friends', 'a Friends tab');
    screens.cancelLink('Home', 'Friends');
    expect(linkOf(screens, 'Home', 'Friends')).toBeUndefined();
  });

  it("refuses a suggestion over a person's link, and one that doesn't say how", () => {
    const screens = service();
    screens.proposeLink('Home', 'HabitDetails');
    expect(() => screens.suggestLink('Home', 'HabitDetails', 'a row')).toThrow(/already recorded/);
    expect(() => screens.suggestLink('Friends', 'HabitDetails', ' ')).toThrow(/Say how/);
  });

  it('asks the Design agent where and how a screen is reached, and shows how and suggestions in hand-offs', () => {
    const screens = service();
    screens.proposeLink('Home', 'HabitDetails', 'a row for each habit');
    const ask = navigationHandoff('Habits', screens.view(), screens.screen('HabitDetails')!);
    expect(ask).toContain('Suggest where and how people get to "Habit details" (HabitDetails) in Habits');
    expect(ask).toContain('Already recorded: Home (Home) opens Habit details (HabitDetails) with a row for each habit.');
    expect(ask).toContain('suggest_link');
    expect(ask).toContain('Friends (Friends, proposed)');
    screens.suggestLink('Friends', 'HabitDetails', "a tap on a friend's habit");
    expect(screenHandoff('Habits', screens.view(), screens.screen('HabitDetails')!)).toContain("Friends (Friends) opens Habit details (HabitDetails) with a tap on a friend's habit (suggested, not accepted yet)");
  });
});

describe('design briefs: the Design agent hands a design to the Build agent (0040)', () => {
  // The to-do app fakes five routes. Its server here answers three, one with another parameter name.
  const handlers = ['POST /auth/login', 'GET /todos', 'PATCH /todos/:todoId'];
  /** The to-do app, with a fake.ts of its five routes, whatever the real one has grown to. */
  function project() {
    const dir = todoCopy();
    writeFileSync(
      path.join(dir, 'mobile', 'src', 'api', 'fake.ts'),
      ["const routes = {", "  'POST /auth/login': () => null,", "  'GET /todos': () => [],", '  "POST /todos": () => null,', "  'PATCH /todos/:id': () => null,", "  'DELETE /todos/:id': () => null,", '};', ''].join('\n'),
    );
    return dir;
  }
  function service() {
    const db = openDatabase(':memory:');
    const screens = createScreenService({ db, project: 'todo-app', projectDir: project(), handlers: () => handlers, designEdits: () => ['mobile/src/screens/TodoListScreen.tsx'] });
    screens.reconcile();
    return screens;
  }

  it("reads the fake routes from the app's fake.ts, and matches routes whatever their parameters are called", () => {
    expect(fakeRoutes(project())).toEqual(['POST /auth/login', 'GET /todos', 'POST /todos', 'PATCH /todos/:id', 'DELETE /todos/:id']);
    expect(sameRoute('patch /todos/:id')).toBe(sameRoute('PATCH /todos/:todoId'));
    expect(fakeRoutes(mkdtempSync(path.join(tmpdir(), 'dg-none-')))).toEqual([]);
  });

  it('works out the contract: the fake routes no server route answers yet', () => {
    expect(service().openRoutes()).toEqual(['POST /todos', 'DELETE /todos/:id']);
    expect(service().view().openRoutes).toEqual(['POST /todos', 'DELETE /todos/:id']);
  });

  it("drafts a brief, and handing it off freezes the contract with the Design agent's notes and the files it changed", () => {
    const screens = service();
    const draft = screens.draftBrief({ title: 'Adding to-dos', screens: ['Todos'], routes: [{ route: 'POST /todos', takes: '{ title }', returns: 'the new Todo', why: 'the Add button' }] });
    expect(draft).toMatchObject({ id: 'b1', status: 'draft', screens: ['Todos'], files: [] });
    const sent = screens.handOffBrief('b1');
    expect(sent.status).toBe('building');
    // Only the open routes its notes name: DELETE belongs to another brief, or to none yet.
    expect(sent.routes).toEqual([{ route: 'POST /todos', takes: '{ title }', returns: 'the new Todo', why: 'the Add button' }]);
    expect(sent.files).toEqual(['mobile/src/screens/TodoListScreen.tsx']);
    expect(screens.view().briefs.map((brief) => brief.status)).toEqual(['building']);
    // Once handed off, its design is fixed until it is sent back.
    expect(() => screens.updateBrief('b1', { summary: 'More' })).toThrow(/building/);
    expect(() => screens.removeBrief('b1')).toThrow(/kept/);
  });

  it("gives a brief that names no routes the open ones no other brief carries, so two briefs don't share routes", () => {
    const screens = service();
    screens.draftBrief({ title: 'Adding', routes: [{ route: 'POST /todos', returns: 'the new Todo' }] });
    screens.handOffBrief('b1');
    screens.draftBrief({ title: 'The rest' });
    expect(screens.handOffBrief('b2').routes).toEqual([{ route: 'DELETE /todos/:id', takes: '', returns: '', why: '' }]);
  });

  it('moves on from building to testing to done, and goes back to design only with a reason', () => {
    const screens = service();
    screens.draftBrief({ title: 'Adding to-dos' });
    expect(() => screens.setBriefStatus('b1', 'testing')).toThrow(/still a draft/);
    screens.handOffBrief('b1');
    expect(() => screens.setBriefStatus('b1', 'needs_design')).toThrow(/Say what the design needs/);
    expect(() => screens.setBriefStatus('b1', 'draft')).toThrow(/status must be/);
    expect(screens.setBriefStatus('b1', 'needs_design', 'The list needs paging')).toMatchObject({ status: 'needs_design', note: 'The list needs paging' });
    expect(screens.updateBrief('b1', { summary: 'With paging' }).summary).toBe('With paging');
    screens.handOffBrief('b1');
    expect(screens.setBriefStatus('b1', 'testing').status).toBe('testing');
    expect(screens.setBriefStatus('b1', 'done').status).toBe('done');
  });

  it('refuses a brief with no title, an unknown screen, or a route that is not a route', () => {
    const screens = service();
    expect(() => screens.draftBrief({ title: ' ' })).toThrow(/title/);
    expect(() => screens.draftBrief({ title: 'X', screens: ['Nowhere'] })).toThrow(/No screen called Nowhere/);
    expect(() => screens.draftBrief({ title: 'X', routes: [{ route: 'todos' }] })).toThrow(/GET \/todos/);
    screens.draftBrief({ title: 'Kept' });
    screens.removeBrief('b1');
    expect(screens.view().briefs).toEqual([]);
  });

  it('hands the Build agent the contract and the steps, and the Test agent the contract to check', () => {
    const screens = service();
    screens.draftBrief({ title: 'Adding to-dos', summary: 'Add a to-do from the list', screens: ['Todos'], routes: [{ route: 'POST /todos', returns: 'the new Todo' }] });
    const brief = screens.handOffBrief('b1');
    const build = briefHandoff('To-do app', screens.view(), brief);
    expect(build).toContain('Build design brief b1, "Adding to-dos", in To-do app.');
    expect(build).toContain('  - POST /todos: returns the new Todo');
    expect(build).not.toContain('DELETE /todos/:id');
    expect(build).toContain('Files the Design agent changed: mobile/src/screens/TodoListScreen.tsx.');
    expect(build).toContain('set brief b1 to testing with set_brief_status');
    expect(build).toContain('needs_design');
    expect(build).toContain('wait for me to approve');
    const test = testHandoff('To-do app', screens.setBriefStatus('b1', 'testing'));
    expect(test).toContain('contract-tests');
    expect(test).toContain('set brief b1 to done');
    expect(test).toContain('Change only test files.');
  });
});
