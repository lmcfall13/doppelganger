import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, type SourceFile } from 'ts-morph';

// Reads a built app's screens and the links between them from its code. Nothing
// here is stored: the registry (src/screens/index.ts) says which screens exist
// and in what order, and each `navigation.navigate('Name')` in a screen is a link.
// A screen file the registry doesn't list yet (written by hand, or by an agent
// outside Doppelgänger) is reported as unlisted, so it can be added instead of lost.

export interface Screen {
  /** The route name, an identifier: `navigate('HabitDetails')`. */
  name: string;
  /** What a person sees in the header. The name when the registry gives none. */
  title: string;
  /** Relative to the app's folder. */
  file: string | null;
  /** The screens this one can open, in the order they appear in its code. */
  links: string[];
}

/** A screen file in src/screens that the registry does not list, so the app can't open it yet. */
export interface UnlistedScreen extends Screen {
  file: string;
  /** The exported component, `FriendProfileScreen`; its route name drops `Screen`. */
  component: string;
}

export interface ScreenMap {
  /** In registry order. The first one opens first. */
  screens: Screen[];
  /** Screen files the registry does not list yet, in file order. */
  unlisted: UnlistedScreen[];
  /** Registry entries that could not be read, said plainly instead of guessed. */
  problems: string[];
}

// Written with /, as every path the page and the API see is, on Windows too.
export const SCREENS_DIR = 'src/screens';
export const REGISTRY = `${SCREENS_DIR}/index.ts`;

export function findScreens(appDir: string): ScreenMap {
  const registryPath = path.join(appDir, REGISTRY);
  if (!existsSync(registryPath)) return { screens: [], unlisted: [], problems: [`There is no ${REGISTRY}`] };

  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { jsx: 4 /* ReactJSX */, allowJs: false } });
  const registry = project.addSourceFileAtPath(registryPath);
  const dir = path.join(appDir, SCREENS_DIR);
  for (const name of readdirSync(dir)) if (/\.tsx?$/.test(name) && name !== 'index.ts') project.addSourceFileAtPath(path.join(dir, name));

  const problems: string[] = [];
  const screens: Screen[] = [];
  for (const entry of registryEntries(registry)) {
    const nameProp = entry.getProperty('name');
    const titleProp = entry.getProperty('title');
    const componentProp = entry.getProperty('component');
    const name = Node.isPropertyAssignment(nameProp) ? stringValue(nameProp.getInitializer()) : null;
    if (!name) {
      problems.push(`An entry in ${REGISTRY} has no name written as a string: ${entry.getText()}`);
      continue;
    }
    const component = Node.isPropertyAssignment(componentProp) ? componentProp.getInitializer() : undefined;
    const source = component && Node.isIdentifier(component) ? definingFile(component) : null;
    if (!source) problems.push(`${name}: its component's file could not be found`);
    screens.push({
      name,
      title: (Node.isPropertyAssignment(titleProp) ? stringValue(titleProp.getInitializer()) : null) ?? name,
      file: source ? relativeFile(appDir, source.getFilePath()) : null,
      links: source ? navigateTargets(source) : [],
    });
  }
  const listed = new Set(screens.map((screen) => screen.file));
  const unlisted: UnlistedScreen[] = [];
  for (const source of project.getSourceFiles()) {
    const file = relativeFile(appDir, source.getFilePath());
    if (source === registry || listed.has(file) || !file.endsWith('.tsx')) continue;
    const component = screenComponent(source);
    const name = component?.replace(/Screen$/, '');
    if (!component || !name || screens.some((screen) => screen.name === name)) continue;
    unlisted.push({ name, title: headingOf(source) ?? words(name), file, component, links: navigateTargets(source) });
  }
  return { screens, unlisted, problems };
}

/** The file's exported screen component: a function whose name ends in `Screen`. */
function screenComponent(file: SourceFile): string | null {
  for (const [name, declarations] of file.getExportedDeclarations()) {
    if (!/^[A-Z]\w*Screen$/.test(name)) continue;
    const declaration = declarations[0];
    if (Node.isFunctionDeclaration(declaration)) return name;
    if (Node.isVariableDeclaration(declaration)) {
      const value = declaration.getInitializer();
      if (value && (Node.isArrowFunction(value) || Node.isFunctionExpression(value))) return name;
    }
  }
  return null;
}

/** The screen's big heading, `<Text style={styles.title}>Friend profile</Text>`, when it is plain text. */
function headingOf(file: SourceFile): string | null {
  for (const element of file.getDescendantsOfKind(SyntaxKind.JsxElement)) {
    const style = element.getOpeningElement().getAttribute('style');
    if (!style || !Node.isJsxAttribute(style) || style.getInitializer()?.getText() !== '{styles.title}') continue;
    const children = element.getJsxChildren();
    if (children.length === 1 && Node.isJsxText(children[0])) return children[0].getText().trim() || null;
  }
  return null;
}

/** "FriendProfile" → "Friend profile". */
function words(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced[0].toUpperCase() + spaced.slice(1);
}

/** The object literals in `export const screens = [...]`. */
export function registryEntries(registry: SourceFile) {
  const array = registry.getVariableDeclaration('screens')?.getInitializerIfKind(SyntaxKind.ArrayLiteralExpression);
  return array ? array.getElements().filter(Node.isObjectLiteralExpression) : [];
}

function definingFile(identifier: Node): SourceFile | null {
  for (const symbol of [identifier.getSymbol()?.getAliasedSymbol(), identifier.getSymbol()]) {
    const declaration = symbol?.getDeclarations()[0];
    if (declaration && !Node.isImportSpecifier(declaration)) return declaration.getSourceFile();
  }
  return null;
}

/** Every `x.navigate('Name')` in the file, deduplicated, in source order. */
function navigateTargets(file: SourceFile): string[] {
  const targets: string[] = [];
  for (const call of file.getDescendantsOfKind(SyntaxKind.CallExpression)) {
    const callee = call.getExpression();
    if (!Node.isPropertyAccessExpression(callee) || callee.getName() !== 'navigate') continue;
    const target = stringValue(call.getArguments()[0]);
    if (target && !targets.includes(target)) targets.push(target);
  }
  return targets;
}

function stringValue(node: Node | undefined): string | null {
  return node && (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) ? node.getLiteralText() : null;
}

/** A file's path inside the app, with / between folders. */
function relativeFile(appDir: string, file: string): string {
  return path.relative(appDir, file).split(path.sep).join('/');
}
