import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind } from 'ts-morph';
import type { Graph } from './schema';

// Which database tables each function touches, read from the SQL written in the
// code. A literal counts only if it starts like a SQL statement, so comments and
// ordinary strings never do. Computed each time, never stored.

export interface TableOptions {
  /** Absolute path of the repository. */
  repoRoot: string;
  /** The app's folder, relative to repoRoot. */
  root: string;
  /** Package folders under root to read. */
  packages: string[];
  /** The process graph. Tables are credited to its nodes. */
  graph: Graph;
}

const SQL = /^\s*(SELECT|INSERT|UPDATE|DELETE|REPLACE|WITH)\b/i;
const TABLE = /\b(?:FROM|INTO|UPDATE|JOIN)\s+["`[]?([A-Za-z_]\w*)/gi;

/** Node ID to the tables its SQL names, sorted. Nodes that run no SQL are left out. */
export function findTables(options: TableOptions): Record<string, string[]> {
  // The file search is case-sensitive, and a shell can spell a folder in another case.
  const appRoot = realpathSync.native(path.resolve(options.repoRoot, options.root));
  const project = new Project({ skipAddingFilesFromTsConfig: true });
  for (const pkg of options.packages) {
    project.addSourceFilesAtPaths(`${posix(path.join(appRoot, pkg))}/src/**/*.{ts,tsx}`);
  }

  const nodesByFile = new Map<string, { id: string; from: number; to: number }[]>();
  for (const [id, node] of Object.entries(options.graph.nodes)) {
    nodesByFile.set(node.file, [...(nodesByFile.get(node.file) ?? []), { id, from: node.lines[0], to: node.lines[1] }]);
  }

  const found = new Map<string, Set<string>>();
  for (const sourceFile of project.getSourceFiles()) {
    const nodes = nodesByFile.get(posix(path.relative(appRoot, sourceFile.getFilePath())));
    if (!nodes) continue;
    const literals = [
      ...sourceFile.getDescendantsOfKind(SyntaxKind.StringLiteral),
      ...sourceFile.getDescendantsOfKind(SyntaxKind.NoSubstitutionTemplateLiteral),
    ];
    for (const literal of literals) {
      if (!Node.isStringLiteral(literal) && !Node.isNoSubstitutionTemplateLiteral(literal)) continue;
      const text = literal.getLiteralText();
      if (!SQL.test(text)) continue;
      const tables = [...text.matchAll(TABLE)].map((match) => match[1]);
      if (!tables.length) continue;

      // The innermost node around the literal, so a factory doesn't collect its methods' tables.
      const line = literal.getStartLineNumber();
      const owner = nodes
        .filter((node) => node.from <= line && line <= node.to)
        .sort((a, b) => a.to - a.from - (b.to - b.from))[0];
      if (!owner) continue;
      const set = found.get(owner.id) ?? new Set<string>();
      for (const table of tables) set.add(table);
      found.set(owner.id, set);
    }
  }

  const out: Record<string, string[]> = {};
  for (const id of [...found.keys()].sort()) out[id] = [...found.get(id)!].sort();
  return out;
}

function posix(file: string): string {
  return file.replace(/\\/g, '/');
}
