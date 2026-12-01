import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

/**
 * Every project is a folder in projects/, beside doppelganger_util/: the to-do app, and each
 * one made with New project. They sit side by side in the repo, so the team sees every
 * project's edits (vault/Decisions/0031). DG_PROJECTS_DIR points a test copy at another folder
 * of projects, so a trial can run on copies without touching the repo's own.
 */
export const projectsDir = process.env.DG_PROJECTS_DIR ? path.resolve(process.env.DG_PROJECTS_DIR) : path.join(repoRoot, 'projects');

/** Doppelganger's own database, for every project. Local to each machine, ignored by git. */
export const storeFile = path.join(repoRoot, 'doppelganger_util', 'doppelganger.sqlite');

/** The template a new project is copied from, and the templates its screens start from. */
export const templatesDir = path.join(repoRoot, 'doppelganger_util', 'templates');

/**
 * Where each part of a project is. Every project has the same layout, the to-do app's: a
 * React Native app in mobile/, an Express server in server/, and shared types in shared/.
 * The graph is built from the server (vault/Decisions/0010 Backend first, frontend and
 * decode deferred.md); numbered tests live in server/ and shared/.
 */
export interface ProjectLayout {
  client: string;
  packages: string[];
  testPackages: string[];
  navigator: string;
  screensDir: string;
}

export const PROJECT_LAYOUT: ProjectLayout = {
  /** The client package: the phone app. */
  client: 'mobile',
  /** The packages the graph is built from. */
  packages: ['server'],
  /** The packages with numbered tests. */
  testPackages: ['server', 'shared'],
  /** The file that registers every screen, relative to the project. */
  navigator: 'mobile/src/navigation/RootNavigator.tsx',
  /** Where screen files go, relative to the project. */
  screensDir: 'mobile/src/screens',
};

/**
 * The ports the open project runs on. One project runs at a time, so every project uses the
 * same ones. A test copy can move them with DG_SERVER_PORT and DG_CLIENT_PORT.
 */
export const ports = {
  server: Number(process.env.DG_SERVER_PORT ?? 3000),
  client: Number(process.env.DG_CLIENT_PORT ?? 8081),
};

/**
 * One project's folder, relative to the repo root, and Doppelganger's files about it, which
 * are committed with it: the graph (decision 0013) and the seed its features start from
 * (decision 0024).
 */
export function projectPaths(slug: string) {
  const root = `projects/${slug}`;
  const own = path.join(repoRoot, root, '.doppelganger');
  return { root, graphFile: path.join(own, 'graph.json'), featuresFile: path.join(own, 'features.json') };
}

/** The to-do app, as it is in projects/: the app people design and build in Doppelgänger. */
export const todoApp = { slug: 'todo-app', ...projectPaths('todo-app'), ...PROJECT_LAYOUT };

/**
 * A frozen copy of the to-do app, the one the tests read. The live app in projects/ changes
 * whenever someone designs or builds in it, so the tests' expectations are pinned to this copy
 * instead. Refresh it on purpose, with its expectations, when the tests should cover more.
 */
const fixtureRoot = 'doppelganger_util/extractor/test/fixtures/todo-app';
export const todoFixture = {
  slug: 'todo-app',
  root: fixtureRoot,
  graphFile: path.join(repoRoot, fixtureRoot, '.doppelganger', 'graph.json'),
  featuresFile: path.join(repoRoot, fixtureRoot, '.doppelganger', 'features.json'),
  ...PROJECT_LAYOUT,
};
