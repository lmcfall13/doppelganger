import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind } from 'ts-morph';
import type { TestInfo, TestList } from './schema';

// Reads the mini-app's tests. A test belongs to Doppelganger's mapping once its
// name starts with a number, as in it('T003 rejects ...'). Tests stay in the mini-app.

export interface TestOptions {
  /** Absolute path of the repository. */
  repoRoot: string;
  /** The app's folder, relative to repoRoot. Test files are relative to it. */
  root: string;
  /** Package folders under root that have a test folder. */
  packages: string[];
}

const NUMBERED = /^(T\d{3}) (.+)$/;
const TEST_CALLS = new Set(['it', 'test', 'it.only', 'it.skip', 'test.only', 'test.skip']);

export function findNumberedTests(options: TestOptions): TestList {
  // The file search is case-sensitive, and a shell can spell a folder in another case.
  const appRoot = realpathSync.native(path.resolve(options.repoRoot, options.root));
  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { allowJs: false } });
  const tests: TestInfo[] = [];
  const unnumbered: TestList['unnumbered'] = [];

  for (const pkg of options.packages) {
    const files = project.addSourceFilesAtPaths(`${posix(path.join(appRoot, pkg))}/test/**/*.test.{ts,tsx}`);
    for (const sourceFile of files.sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()))) {
      const file = posix(path.relative(appRoot, sourceFile.getFilePath()));
      for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        if (!TEST_CALLS.has(call.getExpression().getText())) continue;
        const line = call.getStartLineNumber();
        const first = call.getArguments()[0];
        const name = first && (Node.isStringLiteral(first) || Node.isNoSubstitutionTemplateLiteral(first)) ? first.getLiteralText() : first?.getText() ?? '';
        const match = NUMBERED.exec(name);
        if (match) tests.push({ id: match[1], name: match[2], package: pkg, file, line });
        else unnumbered.push({ file, line, name });
      }
    }
  }

  const counts = new Map<string, number>();
  for (const test of tests) counts.set(test.id, (counts.get(test.id) ?? 0) + 1);
  const duplicates = [...counts].filter(([, count]) => count > 1).map(([id]) => id).sort();

  return { tests: tests.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), unnumbered, duplicates };
}

function posix(file: string): string {
  return file.replace(/\\/g, '/');
}
