import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, type ObjectLiteralExpression } from 'ts-morph';
import type { Json, TestInfo, TestKind, TestList, TestSpec, TestStep } from './schema';

// Reads the mini-app's tests. Each test is written through a helper whose header
// states its data: integrationTest({ id, name, given, steps }) or
// unitTest({ id, name, call, input, expect }). The header is read straight from
// the code, so it must be written as plain data. A bare it('T003 ...') still runs,
// but is reported as unstructured. Tests stay in the mini-app.

export interface TestOptions {
  /** Absolute path of the repository. */
  repoRoot: string;
  /** The app's folder, relative to repoRoot. Test files are relative to it. */
  root: string;
  /** Package folders under root that have a test folder. */
  packages: string[];
  /** Where each package keeps its test files, as globs relative to the package. Default: `test/**` files ending in `.test.ts` or `.test.tsx`. */
  files?: string[];
}

const NUMBERED = /^(T\d{3}) (.+)$/;
const ID = /^T\d{3}$/;
const BARE_CALLS = new Set(['it', 'test', 'it.only', 'it.skip', 'test.only', 'test.skip']);
const HELPERS: Record<string, Exclude<TestKind, 'unstructured'>> = { integrationTest: 'integration', unitTest: 'unit' };

export function findNumberedTests(options: TestOptions): TestList {
  // The file search is case-sensitive, and a shell can spell a folder in another case.
  const appRoot = realpathSync.native(path.resolve(options.repoRoot, options.root));
  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { allowJs: false } });
  const tests: TestInfo[] = [];
  const unnumbered: TestList['unnumbered'] = [];

  for (const pkg of options.packages) {
    const files = project.addSourceFilesAtPaths((options.files ?? ['test/**/*.test.{ts,tsx}']).map((glob) => `${posix(path.join(appRoot, pkg))}/${glob}`));
    for (const sourceFile of files.sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()))) {
      const file = posix(path.relative(appRoot, sourceFile.getFilePath()));
      for (const call of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)) {
        const callee = call.getExpression().getText();
        const line = call.getStartLineNumber();
        const first = call.getArguments()[0];

        const kind = HELPERS[callee];
        if (kind) {
          const header = first && Node.isObjectLiteralExpression(first) ? first : undefined;
          const id = header ? stringField(header, 'id') : undefined;
          const name = header ? stringField(header, 'name') : undefined;
          if (!header || !id || !ID.test(id) || !name) {
            unnumbered.push({ file, line, name: name ?? first?.getText() ?? '' });
            continue;
          }
          const problems: string[] = [];
          tests.push({ id, name, package: pkg, file, line, kind, spec: readSpec(kind, header, problems), problems });
          continue;
        }

        if (!BARE_CALLS.has(callee)) continue;
        const title = first && (Node.isStringLiteral(first) || Node.isNoSubstitutionTemplateLiteral(first)) ? first.getLiteralText() : first?.getText() ?? '';
        const match = NUMBERED.exec(title);
        if (match) {
          tests.push({
            id: match[1],
            name: match[2],
            package: pkg,
            file,
            line,
            kind: 'unstructured',
            spec: null,
            problems: ['Write this test with integrationTest or unitTest, so its data can be shown.'],
          });
        } else {
          unnumbered.push({ file, line, name: title });
        }
      }
    }
  }

  const counts = new Map<string, number>();
  for (const test of tests) counts.set(test.id, (counts.get(test.id) ?? 0) + 1);
  const duplicates = [...counts].filter(([, count]) => count > 1).map(([id]) => id).sort();
  const sorted = tests.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {
    tests: sorted,
    unnumbered,
    duplicates,
    unstructured: sorted.filter((test) => test.kind === 'unstructured').map((test) => test.id),
  };
}

function readSpec(kind: Exclude<TestKind, 'unstructured'>, header: ObjectLiteralExpression, problems: string[]): TestSpec {
  const hasCheck = !!header.getProperty('check');
  if (kind === 'unit') {
    const call = header.getProperty('call');
    return {
      kind,
      call: call && Node.isPropertyAssignment(call) ? (call.getInitializer()?.getText() ?? '') : call && Node.isShorthandPropertyAssignment(call) ? call.getName() : '',
      input: asArray(field(header, 'input', problems), 'input', problems),
      expect: field(header, 'expect', problems),
      hasCheck,
    };
  }
  const given = field(header, 'given', problems) ?? {};
  const steps = asArray(field(header, 'steps', problems), 'steps', problems);
  if (steps.length === 0) problems.push('steps is empty: an integration test needs at least one request.');
  return {
    kind,
    given: isObject(given) ? (given as { users?: string[]; todos?: Record<string, string[]> }) : {},
    steps: steps.map((step, index) => toStep(step, index, problems)),
    hasCheck,
  };
}

function toStep(value: Json, index: number, problems: string[]): TestStep {
  const step = isObject(value) ? value : {};
  const request = isObject(step.request) ? step.request : {};
  const expect = isObject(step.expect) ? step.expect : {};
  if (typeof request.method !== 'string' || typeof request.path !== 'string') problems.push(`steps[${index}].request needs a method and a path.`);
  if (typeof expect.status !== 'number') problems.push(`steps[${index}].expect needs a status.`);
  return {
    ...(typeof step.as === 'string' ? { as: step.as } : {}),
    request: {
      method: String(request.method ?? ''),
      path: String(request.path ?? ''),
      ...(request.body !== undefined ? { body: request.body } : {}),
    },
    expect: {
      status: typeof expect.status === 'number' ? expect.status : 0,
      ...(expect.body !== undefined ? { body: expect.body } : {}),
    },
  };
}

function stringField(header: ObjectLiteralExpression, name: string): string | undefined {
  const property = header.getProperty(name);
  const value = property && Node.isPropertyAssignment(property) ? property.getInitializer() : undefined;
  return value && (Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value)) ? value.getLiteralText() : undefined;
}

function field(header: ObjectLiteralExpression, name: string, problems: string[]): Json {
  const property = header.getProperty(name);
  if (!property) return null;
  if (!Node.isPropertyAssignment(property)) {
    problems.push(`${name} is computed: write it as plain data so it can be shown.`);
    return { $code: property.getText() };
  }
  return literal(property.getInitializer(), name, problems);
}

/** A value written as plain data. Anything computed is kept as its code and reported. */
function literal(node: Node | undefined, where: string, problems: string[]): Json {
  if (!node) return null;
  if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return node.getLiteralText();
  if (Node.isNumericLiteral(node)) return Number(node.getLiteralValue());
  if (Node.isPrefixUnaryExpression(node) && node.getOperatorToken() === SyntaxKind.MinusToken && Node.isNumericLiteral(node.getOperand())) {
    return -Number(node.getOperand().getText());
  }
  if (node.getKind() === SyntaxKind.TrueKeyword) return true;
  if (node.getKind() === SyntaxKind.FalseKeyword) return false;
  if (node.getKind() === SyntaxKind.NullKeyword) return null;
  if (Node.isAsExpression(node) || Node.isSatisfiesExpression(node) || Node.isParenthesizedExpression(node)) {
    return literal(node.getExpression(), where, problems);
  }
  if (Node.isArrayLiteralExpression(node)) return node.getElements().map((element, index) => literal(element, `${where}[${index}]`, problems));
  if (Node.isObjectLiteralExpression(node)) {
    const out: Record<string, Json> = {};
    for (const property of node.getProperties()) {
      if (Node.isPropertyAssignment(property)) {
        const key = property.getNameNode();
        const name = Node.isStringLiteral(key) || Node.isNoSubstitutionTemplateLiteral(key) ? key.getLiteralText() : key.getText();
        out[name] = literal(property.getInitializer(), `${where}.${name}`, problems);
      } else {
        problems.push(`${where} has a computed part (${property.getText()}): write it as plain data so it can be shown.`);
      }
    }
    return out;
  }
  problems.push(`${where} is computed (${node.getText()}): write it as plain data so it can be shown.`);
  return { $code: node.getText() };
}

function asArray(value: Json, name: string, problems: string[]): Json[] {
  if (Array.isArray(value)) return value;
  if (value !== null) problems.push(`${name} should be a list.`);
  return [];
}

function isObject(value: unknown): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function posix(file: string): string {
  return file.replace(/\\/g, '/');
}
