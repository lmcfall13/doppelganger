import path from 'node:path';
import { PROJECT_LAYOUT, type ProjectLayout } from '@doppelganger/extractor';
import type { StockContext } from '../runner';

// The stock adapters are today's extractor, for projects laid out like the to-do app. A project
// with another layout says so in its adapters.json `settings`, which override the to-do app's.

export interface Where {
  /** Absolute path of the folder the extractor treats as the repository. */
  repoRoot: string;
  /** The project's folder, relative to it: `projects/todo-app`, which is what graph.json records. */
  root: string;
  layout: ProjectLayout;
}

export function where({ projectDir, settings }: StockContext): Where {
  const parent = path.dirname(projectDir);
  // A project in `<repo>/projects/<slug>` is `projects/<slug>` to the repo. Anywhere else it is its own folder.
  const inProjects = path.basename(parent) === 'projects';
  const repoRoot = inProjects ? path.dirname(parent) : parent;
  const root = path.relative(repoRoot, projectDir).split(path.sep).join('/');
  const layout: ProjectLayout = { ...PROJECT_LAYOUT };
  for (const key of ['client', 'navigator', 'screensDir'] as const) {
    const value = settings[key];
    if (typeof value === 'string') layout[key] = value;
  }
  for (const key of ['packages', 'testPackages'] as const) {
    const value = settings[key];
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) layout[key] = value as string[];
  }
  return { repoRoot, root, layout };
}
