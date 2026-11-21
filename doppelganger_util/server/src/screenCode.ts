import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findScreens, PROJECT_LAYOUT, stackScreens, type ScreenMap } from '@doppelganger/extractor';
import { Node, Project, SyntaxKind } from 'ts-morph';

// Writes a screen or a link into a project's code from templates, the way the to-do app
// is written: a screen is a file in mobile/src/screens, registered as a <Stack.Screen> in
// mobile/src/navigation/RootNavigator.tsx with its route name in RootStackParamList, and a
// link is a button that calls navigation.navigate. Only the agent calls these, through
// Build's tools, once a person has approved the change (vault/Decisions/0033). Drawing on
// Build never writes code.

export class CodeError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Where a new screen's buttons to other screens go. Each new link is written just above it. */
export const LINKS_MARKER = '{/* Doppelgänger adds links to other screens here */}';

const TYPES_FILE = 'mobile/src/navigation/types.ts';

/** "Habit details" → "HabitDetails": the route name, an identifier. Null when there is no letter to start with. */
export function screenName(title: string): string | null {
  const words = title
    .normalize('NFKD')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean);
  const name = words.map((word) => word[0].toUpperCase() + word.slice(1)).join('').replace(/Screen$/, '');
  return /^[A-Za-z]/.test(name) ? name : null;
}

/**
 * Writes a new screen from the template and registers it. `beside` is a screen it should sit
 * with in the navigator, such as the one that opens it, so it is there in the same state
 * (logged in, say). Returns the screens as the code now has them.
 */
export function createScreen(projectDir: string, input: { name: string; title: string; beside?: string }): ScreenMap {
  const { name, title } = input;
  if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) throw new CodeError(400, `${name} is not a route name: start with a capital letter, then letters and numbers`);
  const map = findScreens(projectDir);
  if (map.screens.some((screen) => screen.name === name)) throw new CodeError(409, `There is already a screen called ${name}`);
  const component = `${name}Screen`;
  const file = `${PROJECT_LAYOUT.screensDir}/${component}.tsx`;
  if (existsSync(path.join(projectDir, file))) throw new CodeError(409, `${file} already exists`);
  mkdirSync(path.dirname(path.join(projectDir, file)), { recursive: true });
  writeFileSync(path.join(projectDir, file), screenSource(name, component, title));
  register(projectDir, { name, title, component, file, beside: input.beside });
  return findScreens(projectDir);
}

/** Registers a screen file the navigator doesn't use yet, leaving its code as it is. */
export function addUnlisted(projectDir: string, name: string): ScreenMap {
  const screen = findScreens(projectDir).unlisted.find((candidate) => candidate.name === name);
  if (!screen) throw new CodeError(404, `No unlisted screen file for ${name}`);
  register(projectDir, { name: screen.name, title: screen.title, component: screen.component, file: screen.file });
  return findScreens(projectDir);
}

function register(projectDir: string, screen: { name: string; title: string; component: string; file: string; beside?: string }) {
  const navigatorFile = path.join(projectDir, PROJECT_LAYOUT.navigator);
  if (!existsSync(navigatorFile)) throw new CodeError(409, `There is no ${PROJECT_LAYOUT.navigator} to register ${screen.name} in`);
  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { jsx: 4 } });
  const navigator = project.addSourceFileAtPath(navigatorFile);
  const screenFile = path.join(projectDir, screen.file);
  const exported = project.addSourceFileAtPath(screenFile).getDefaultExportSymbol() ? 'default' : 'named';

  // The <Stack.Screen> goes after the last one in the same list as `beside`, or after the
  // last one that sits in a list at all (not alone in a `cond ? (...) : (...)` branch).
  const elements = stackScreens(navigator);
  const inList = elements.filter((element) => {
    const parent = (Node.isJsxOpeningElement(element) ? element.getParentOrThrow() : element).getParent();
    return parent && (Node.isJsxElement(parent) || Node.isJsxFragment(parent));
  });
  const besideElement = screen.beside
    ? inList.find((element) => element.getAttribute('name')?.getText().includes(`"${screen.beside}"`) || element.getAttribute('name')?.getText().includes(`'${screen.beside}'`))
    : undefined;
  const siblings = besideElement ? inList.filter((element) => element.getParent() === besideElement.getParent()) : inList;
  const anchor = siblings.at(-1);
  if (!anchor) throw new CodeError(409, `${PROJECT_LAYOUT.navigator} has no <Stack.Screen> list to add ${screen.name} to`);
  const anchorNode = Node.isJsxOpeningElement(anchor) ? anchor.getParentOrThrow() : anchor;
  const tag = anchor.getTagNameNode().getText();
  const text = navigator.getFullText();
  const lineStart = text.lastIndexOf('\n', anchorNode.getStart()) + 1;
  const indent = text.slice(lineStart, anchorNode.getStart()).match(/^\s*/)?.[0] ?? '';
  const element = `${tag} name=${jsxString(screen.name)} component={${screen.component}} options={{ title: ${quote(screen.title)} }} />`;
  let next = `${text.slice(0, anchorNode.getEnd())}\n${indent}<${element}${text.slice(anchorNode.getEnd())}`;

  // The import, after the last one.
  const from = importPath(navigatorFile, screenFile);
  const importLine = exported === 'default' ? `import ${screen.component} from '${from}';` : `import { ${screen.component} } from '${from}';`;
  const lastImport = navigator.getImportDeclarations().at(-1);
  const at = lastImport ? lastImport.getEnd() : 0;
  next = `${next.slice(0, at)}${lastImport ? '\n' : ''}${importLine}${lastImport ? '' : '\n'}${next.slice(at)}`;
  writeFileSync(navigatorFile, next);

  addRouteName(projectDir, screen.name);
}

/** Adds `Name: undefined;` to RootStackParamList, when the project types its routes. */
function addRouteName(projectDir: string, name: string) {
  const file = path.join(projectDir, TYPES_FILE);
  if (!existsSync(file)) return;
  const project = new Project({ skipAddingFilesFromTsConfig: true });
  const types = project.addSourceFileAtPath(file);
  const literal = types.getTypeAlias('RootStackParamList')?.getTypeNode();
  if (!literal || !Node.isTypeLiteral(literal) || literal.getProperty(name)) return;
  literal.addProperty({ name, type: 'undefined' });
  types.saveSync();
}

/**
 * Adds a button on `from` that opens `to`. It goes above the template's marker; without
 * one, at the end of the screen's outermost element. A screen whose component doesn't take
 * `navigation` can't navigate, so it is refused with the reason.
 */
export function addLink(projectDir: string, from: string, to: string): ScreenMap {
  const map = findScreens(projectDir);
  const source = map.screens.find((screen) => screen.name === from);
  const target = map.screens.find((screen) => screen.name === to);
  if (!source) throw new CodeError(404, `No screen called ${from}`);
  if (!target) throw new CodeError(404, `No screen called ${to}`);
  if (from === to) throw new CodeError(400, 'A screen cannot link to itself');
  if (!source.file) throw new CodeError(409, `${source.title}'s file could not be found`);

  const file = path.join(projectDir, source.file);
  const text = readFileSync(file, 'utf8');
  // The writer's own check, so it doesn't write the same button twice. Build doesn't read links from the code.
  if (new RegExp(`\\.navigate\\(\\s*['"\`]${to}['"\`]`).test(text)) throw new CodeError(409, `${source.title} already opens ${target.title}`);
  if (!/\bnavigation\b/.test(text)) throw new CodeError(409, `${source.file} doesn't take navigation, so it can't open another screen yet`);
  const at = text.indexOf(LINKS_MARKER);
  if (at >= 0) {
    const lineStart = text.lastIndexOf('\n', at) + 1;
    const indent = text.slice(lineStart, at);
    writeFileSync(file, text.slice(0, lineStart) + linkSource(target.name, target.title, indent, true) + text.slice(lineStart));
  } else {
    const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { jsx: 4 } });
    const code = project.addSourceFileAtPath(file);
    const root = code.getDescendantsOfKind(SyntaxKind.ReturnStatement).map((ret) => ret.getExpression()).map((value) => (value && Node.isParenthesizedExpression(value) ? value.getExpression() : value)).find((value) => value && Node.isJsxElement(value));
    if (!root || !Node.isJsxElement(root)) throw new CodeError(409, `${source.file} has no element to add the button to`);
    const closing = root.getClosingElement();
    const lineStart = text.lastIndexOf('\n', closing.getStart()) + 1;
    const indent = `${text.slice(lineStart, closing.getStart()).match(/^\s*/)?.[0] ?? ''}  `;
    let next = text.slice(0, lineStart) + linkSource(target.name, target.title, indent, false) + text.slice(lineStart);
    next = ensureNamedImports(next, 'react-native', ['Pressable', 'Text']);
    writeFileSync(file, next);
  }
  return findScreens(projectDir);
}

/** Type errors in the project's phone app, one line each. Empty when it typechecks. */
export function typecheck(repoRoot: string, projectDir: string): Promise<string[]> {
  const tsc = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  const appDir = path.join(projectDir, PROJECT_LAYOUT.client);
  return new Promise((resolve) => {
    execFile(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', appDir], { cwd: appDir, timeout: 120_000, maxBuffer: 16 * 1024 * 1024 }, (_error, stdout) => {
      resolve(
        stdout
          .split('\n')
          .filter((line) => /error TS\d+/.test(line))
          .map((line) => line.trim()),
      );
    });
  });
}

function screenSource(name: string, component: string, title: string): string {
  return `import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, '${name}'>;

export default function ${component}({ navigation }: Props) {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>${jsxText(title)}</Text>
      ${LINKS_MARKER}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: '700' },
  link: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#f2f2f7' },
  linkText: { fontSize: 17, color: '#007aff' },
});
`;
}

/** A button that opens `target`, written as the template writes them. */
function linkSource(target: string, title: string, indent: string, styled: boolean): string {
  const style = (name: string) => (styled ? ` style={styles.${name}}` : '');
  return [
    `${indent}<Pressable${style('link')} onPress={() => navigation.navigate(${quote(target)})}>`,
    `${indent}  <Text${style('linkText')}>${jsxText(title)}</Text>`,
    `${indent}</Pressable>`,
    '',
  ].join('\n');
}

/** Adds names to `import { … } from 'module'`, or a new import when there is none. */
function ensureNamedImports(text: string, module: string, names: string[]): string {
  const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { jsx: 4 } });
  const code = project.createSourceFile('file.tsx', text);
  const existing = code.getImportDeclaration((declaration) => declaration.getModuleSpecifierValue() === module && !declaration.isTypeOnly());
  const missing = names.filter((name) => !existing?.getNamedImports().some((specifier) => specifier.getName() === name));
  if (!missing.length) return text;
  if (existing) existing.addNamedImports(missing);
  else code.insertImportDeclaration(code.getImportDeclarations().length, { namedImports: missing, moduleSpecifier: module });
  return code.getFullText();
}

function importPath(fromFile: string, toFile: string): string {
  const relative = path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/').replace(/\.tsx?$/, '');
  return relative.startsWith('.') ? relative : `./${relative}`;
}

function quote(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function jsxString(text: string): string {
  return /["\\{}]/.test(text) ? `{${quote(text)}}` : `"${text}"`;
}

function jsxText(text: string): string {
  return text.replace(/[{}<>]/g, (ch) => `{'${ch}'}`);
}
