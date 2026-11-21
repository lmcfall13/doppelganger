import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findScreens, REGISTRY, registryEntries, SCREENS_DIR, type Screen, type ScreenMap } from '@doppelganger/extractor';
import { IndentationText, Node, Project, QuoteKind, SyntaxKind } from 'ts-morph';

// Apps built inside Doppelganger. Each one is a folder in the apps folder, outside
// the repo (appsDir in extractor/src/config.ts), started from
// doppelganger_util/templates/expo-app and changed only through the functions
// here, which write ordinary code. What the app contains is then read back from
// that code (findScreens), never kept on the side.
//
// The apps folder is an npm workspace of its own, with its own node_modules, so Expo,
// Babel and TypeScript find the app's packages the usual way.

export interface AppInfo {
  slug: string;
  name: string;
  description: string;
  /** Relative to the repo root. */
  root: string;
  /** `example` is the to-do app the graph is built from; `built` was made here. */
  kind: 'example' | 'built';
}

export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Where a new screen's buttons to other screens go. Each new link is written just above it. */
export const LINKS_MARKER = '{/* Doppelgänger adds links to other screens here */}';

export interface BuiltAppsOptions {
  repoRoot: string;
  /** The apps folder, absolute. Outside the repo, so apps people make are never committed. */
  appsDir: string;
  /** Installs the apps folder's packages. Defaults to npm install; tests pass a stand-in. */
  install?: (appsDir: string) => Promise<void>;
  templateDir: string;
  /** The to-do app, listed first so it can be reopened. */
  example: AppInfo;
  /** Type errors in a built app, one line each. Defaults to running the repo's tsc. */
  typecheck?: (appDir: string) => Promise<string[]>;
}

/**
 * Where a screen's description came from. `person`: written or edited by someone, and the truth
 * about what the screen is for. `generated`: written by the agent when the screen was made, a best
 * guess until someone edits it. `generating`: being written now. `none`: there is none yet.
 */
export type DescriptionFrom = 'person' | 'generated' | 'generating' | 'none';

export interface ScreenMeta {
  description: string;
  from: 'person' | 'generated';
  updated: string;
}

/** A screen as the code has it, plus what only Doppelgänger keeps about it. */
export interface ScreenInfo extends Screen {
  description: string;
  descriptionFrom: DescriptionFrom;
  /** Why the last attempt to write a description failed. */
  descriptionError: string | null;
}

export interface ScreenList extends ScreenMap {
  screens: ScreenInfo[];
}

export function createBuiltApps(options: BuiltAppsOptions) {
  const { appsDir } = options;
  const dirOf = (app: AppInfo) => path.join(options.repoRoot, app.root);

  function list(): AppInfo[] {
    const built = existsSync(appsDir)
      ? readdirSync(appsDir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && existsSync(path.join(appsDir, entry.name, 'app.json')))
          .map((entry) => read(entry.name))
      : [];
    return [options.example, ...built.sort((a, b) => a.name.localeCompare(b.name))];
  }

  function read(slug: string): AppInfo {
    const config = JSON.parse(readFileSync(path.join(appsDir, slug, 'app.json'), 'utf8'));
    return {
      slug,
      name: config.expo?.name ?? slug,
      description: config.expo?.extra?.doppelganger?.description ?? '',
      root: path.relative(options.repoRoot, path.join(appsDir, slug)).split(path.sep).join('/'),
      kind: 'built',
    };
  }

  function get(slug: string): AppInfo {
    const app = list().find((candidate) => candidate.slug === slug);
    if (!app) throw new AppError(404, `No app called ${slug}`);
    return app;
  }

  function builtApp(slug: string): AppInfo {
    const app = get(slug);
    if (app.kind !== 'built') throw new AppError(400, `${app.name} was not built in Doppelganger, so its screens are not edited here`);
    return app;
  }

  function create(input: { name: string; description?: string; screens?: string[] }): AppInfo {
    const name = input.name.trim();
    const slug = slugify(name);
    if (!slug) throw new AppError(400, 'Give the app a name with at least one letter or number');
    if (list().some((app) => app.slug === slug)) throw new AppError(409, `There is already an app at ${path.join(appsDir, slug)}`);

    workspaceRoot();
    const dir = path.join(appsDir, slug);
    cpSync(options.templateDir, dir, { recursive: true });
    const pkgFile = path.join(dir, 'package.json');
    writeFileSync(pkgFile, readFileSync(pkgFile, 'utf8').replaceAll('__SLUG__', slug));
    const configFile = path.join(dir, 'app.json');
    const config = JSON.parse(readFileSync(configFile, 'utf8'));
    config.expo.name = name;
    config.expo.slug = slug;
    config.expo.extra.doppelganger.description = input.description?.trim() ?? '';
    writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);

    const app = read(slug);
    const titles = (input.screens ?? []).map((title) => title.trim()).filter(Boolean);
    for (const title of titles.length ? titles : ['Home']) addScreen(slug, title);
    return app;
  }

  /** The apps folder's own package.json: every app in it is a workspace. */
  function workspaceRoot() {
    mkdirSync(appsDir, { recursive: true });
    const file = path.join(appsDir, 'package.json');
    if (!existsSync(file)) {
      writeFileSync(file, `${JSON.stringify({ name: 'doppelganger-apps', private: true, workspaces: ['*'] }, null, 2)}\n`);
    }
  }

  // One install at a time: two apps made in a row share one node_modules.
  let installing: Promise<void> = Promise.resolve();
  /**
   * Makes sure the app's packages are installed before it starts: the first app installs
   * Expo and React Native into the apps folder, and each new one is linked in.
   */
  function install(slug: string): Promise<void> {
    const app = builtApp(slug);
    const ready = () => existsSync(path.join(appsDir, 'node_modules', 'expo', 'package.json')) && existsSync(path.join(appsDir, 'node_modules', '@apps', slug));
    const next = installing.then(async () => {
      if (ready()) return;
      workspaceRoot();
      await (options.install ?? npmInstall)(appsDir);
      if (!ready()) throw new AppError(500, `Installing ${app.name}'s packages in ${appsDir} did not finish`);
    });
    installing = next.catch(() => undefined);
    return next;
  }

  function screens(slug: string): ScreenMap {
    return findScreens(dirOf(builtApp(slug)));
  }

  function addScreen(slug: string, title: string): ScreenMap {
    const dir = dirOf(builtApp(slug));
    const clean = title.trim();
    const name = screenName(clean);
    if (!name) throw new AppError(400, 'Give the screen a name that starts with a letter');
    if (findScreens(dir).screens.some((screen) => screen.name === name)) throw new AppError(409, `There is already a screen called ${name}`);

    const component = `${name}Screen`;
    const file = path.join(dir, SCREENS_DIR, `${component}.tsx`);
    if (existsSync(file)) throw new AppError(409, `${path.relative(options.repoRoot, file)} already exists`);
    writeFileSync(file, screenSource(component, clean));
    register(dir, name, clean, component, `./${component}`);
    return findScreens(dir);
  }

  /** Adds a screen to the registry, last, so the app can open it. Its file must already exist. */
  function register(dir: string, name: string, title: string, component: string, from: string) {
    const project = new Project({
      skipAddingFilesFromTsConfig: true,
      manipulationSettings: { quoteKind: QuoteKind.Single, indentationText: IndentationText.TwoSpaces },
    });
    const registry = project.addSourceFileAtPath(path.join(dir, REGISTRY));
    const array = registry.getVariableDeclarationOrThrow('screens').getInitializerIfKindOrThrow(SyntaxKind.ArrayLiteralExpression);
    const lastImport = registry.getImportDeclarations().at(-1);
    registry.insertImportDeclaration(lastImport ? lastImport.getChildIndex() + 1 : 0, {
      namedImports: [component],
      moduleSpecifier: from,
    });
    array.addElement(`{ name: ${quote(name)}, title: ${quote(title)}, component: ${component} }`, { useNewLines: true });
    registry.saveSync();
  }

  /**
   * Adds a screen file the registry doesn't list (written by hand or by an agent outside
   * Doppelgänger), so the app can open it and the map shows it. Its code is left as it is.
   */
  function addUnlisted(slug: string, name: string): ScreenMap {
    const dir = dirOf(builtApp(slug));
    const screen = findScreens(dir).unlisted.find((candidate) => candidate.name === name);
    if (!screen) throw new AppError(404, `No unlisted screen file for ${name}`);
    register(dir, screen.name, screen.title, screen.component, `./${path.basename(screen.file).replace(/\.tsx$/, '')}`);
    return findScreens(dir);
  }

  function addLink(slug: string, from: string, to: string): ScreenMap {
    const dir = dirOf(builtApp(slug));
    const map = findScreens(dir);
    const source = map.screens.find((screen) => screen.name === from);
    const target = map.screens.find((screen) => screen.name === to);
    if (!source) throw new AppError(404, `No screen called ${from}`);
    if (!target) throw new AppError(404, `No screen called ${to}`);
    if (from === to) throw new AppError(400, 'A screen cannot link to itself');
    if (source.links.includes(to)) throw new AppError(409, `${source.title} already links to ${target.title}`);
    if (!source.file) throw new AppError(409, `${source.title}'s file could not be found`);

    const file = path.join(dir, source.file);
    const text = readFileSync(file, 'utf8');
    const at = text.indexOf(LINKS_MARKER);
    if (at < 0) throw new AppError(409, `${source.file} no longer has the line Doppelgänger adds links above, so the link was not added`);
    const lineStart = text.lastIndexOf('\n', at) + 1;
    const indent = text.slice(lineStart, at);
    writeFileSync(file, text.slice(0, lineStart) + linkSource(target.name, target.title, indent) + text.slice(lineStart));
    return findScreens(dir);
  }

  const typecheck = options.typecheck ?? ((dir: string) => runTsc(options.repoRoot, dir));

  function screenOf(slug: string, name: string) {
    const app = builtApp(slug);
    const screen = findScreens(dirOf(app)).screens.find((candidate) => candidate.name === name);
    if (!screen?.file) throw new AppError(404, `No screen called ${name}`);
    return { app, screen: { ...screen, file: screen.file } };
  }

  // What each screen is for, which its code can't say (as features.json is for features, 0019).
  // Kept in the app's .doppelganger/screens.json, keyed by route name, so a rename keeps it.
  const metaFile = (app: AppInfo) => path.join(dirOf(app), '.doppelganger', 'screens.json');
  function readMeta(app: AppInfo): Record<string, ScreenMeta> {
    const file = metaFile(app);
    return existsSync(file) ? ((JSON.parse(readFileSync(file, 'utf8')) as { screens: Record<string, ScreenMeta> }).screens ?? {}) : {};
  }
  function writeMeta(app: AppInfo, screens: Record<string, ScreenMeta>) {
    const file = metaFile(app);
    mkdirSync(path.dirname(file), { recursive: true });
    const sorted = Object.fromEntries(Object.keys(screens).sort().map((key) => [key, screens[key]]));
    writeFileSync(file, `${JSON.stringify({ screens: sorted }, null, 2)}\n`);
  }
  function withMeta(slug: string, map: ScreenMap): ScreenList {
    const meta = readMeta(builtApp(slug));
    return {
      ...map,
      screens: map.screens.map((screen) => {
        const saved = meta[screen.name];
        return {
          ...screen,
          description: saved?.description ?? '',
          descriptionFrom: saved?.from ?? 'none',
          descriptionError: null,
        };
      }),
    };
  }

  /** A person's description: from now on the truth about what the screen is for. Empty clears it. */
  function setDescription(slug: string, name: string, text: string): ScreenList {
    const { app } = screenOf(slug, name);
    const meta = readMeta(app);
    const clean = text.trim();
    if (clean) meta[name] = { description: clean, from: 'person', updated: new Date().toISOString() };
    else delete meta[name];
    writeMeta(app, meta);
    return withMeta(slug, findScreens(dirOf(app)));
  }

  /** Changes the title a person sees. The route name stays, so every link to the screen still works. */
  function rename(slug: string, name: string, title: string): ScreenList {
    const { app, screen } = screenOf(slug, name);
    const dir = dirOf(app);
    const clean = title.trim();
    if (!clean) throw new AppError(400, 'Give the screen a name');
    const project = new Project({ skipAddingFilesFromTsConfig: true, manipulationSettings: { quoteKind: QuoteKind.Single } });
    const registry = project.addSourceFileAtPath(path.join(dir, REGISTRY));
    const entry = registryEntries(registry).find((candidate) => {
      const prop = candidate.getProperty('name');
      return prop && Node.isPropertyAssignment(prop) && prop.getInitializer()?.getText().slice(1, -1) === name;
    });
    const titleProp = entry?.getProperty('title');
    if (!entry) throw new AppError(409, `${REGISTRY} has no entry for ${name}`);
    if (titleProp && Node.isPropertyAssignment(titleProp)) titleProp.setInitializer(quote(clean));
    else entry.addPropertyAssignment({ name: 'title', initializer: quote(clean) });
    registry.saveSync();
    // The template's big heading shows the title too. Changed only while it still reads the old one.
    const file = path.join(dir, screen.file);
    const code = readFileSync(file, 'utf8');
    const heading = `<Text style={styles.title}>${jsxText(screen.title)}</Text>`;
    if (code.split(heading).length === 2) writeFileSync(file, code.replace(heading, `<Text style={styles.title}>${jsxText(clean)}</Text>`));
    return withMeta(slug, findScreens(dir));
  }

  return {
    list,
    get,
    create,
    install,
    appsDir: () => appsDir,
    // Every screen list that leaves here carries each screen's description.
    screens: (slug: string) => withMeta(slug, screens(slug)),
    addScreen: (slug: string, title: string) => withMeta(slug, addScreen(slug, title)),
    addLink: (slug: string, from: string, to: string) => withMeta(slug, addLink(slug, from, to)),
    addUnlisted: (slug: string, name: string) => withMeta(slug, addUnlisted(slug, name)),
    setDescription,
    rename,
    /** Type errors in the app, one line each. */
    typecheck: (slug: string) => typecheck(dirOf(builtApp(slug))),
  };
}

function npmInstall(appsDir: string): Promise<void> {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  return new Promise((resolve, reject) => {
    execFile(npm, ['install', '--prefer-offline', '--no-audit', '--no-fund'], { cwd: appsDir, timeout: 600_000, maxBuffer: 16 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) reject(new AppError(500, `npm install in ${appsDir} failed: ${stderr.trim().split('\n').slice(-3).join(' ') || error.message}`));
      else resolve();
    });
  });
}

function runTsc(repoRoot: string, appDir: string): Promise<string[]> {
  const tsc = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  return new Promise((resolve) => {
    execFile(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', appDir], { cwd: appDir, timeout: 60_000 }, (_error, stdout) => {
      resolve(
        stdout
          .split('\n')
          .filter((line) => /error TS\d+/.test(line))
          .map((line) => `Type error: ${line.trim()}`),
      );
    });
  });
}

export type BuiltApps = ReturnType<typeof createBuiltApps>;

/** "Habit tracker!" → "habit-tracker". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** "habit details" → "HabitDetails". Null if no letter leads. */
export function screenName(title: string): string | null {
  const name = title
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
  return /^[A-Z]/.test(name) ? name : null;
}

function screenSource(component: string, title: string): string {
  return `import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ScreenProps } from '../navigation';

export function ${component}({ navigation }: ScreenProps) {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>${jsxText(title)}</Text>
      ${LINKS_MARKER}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 12 },
  link: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#1f6feb' },
  linkText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
`;
}

function linkSource(target: string, title: string, indent: string): string {
  return [
    `${indent}<Pressable style={styles.link} onPress={() => navigation.navigate(${quote(target)})}>`,
    `${indent}  <Text style={styles.linkText}>${jsxText(title)}</Text>`,
    `${indent}</Pressable>`,
    '',
  ].join('\n');
}

/** A single-quoted string literal, the repo's style. */
function quote(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function jsxText(text: string): string {
  return text.replace(/[{}<>]/g, (ch) => `{'${ch}'}`);
}
