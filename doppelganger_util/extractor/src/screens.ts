import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, type JsxAttributeLike, type SourceFile } from 'ts-morph';
import { PROJECT_LAYOUT, type ProjectLayout } from './config';

// Reads a project's screens and the links between them from its code, as React Navigation
// has them. The navigator (mobile/src/navigation/RootNavigator.tsx) registers each screen:
//
//   <Stack.Screen name="Todos" component={TodoListScreen} options={{ title: 'My todos' }} />
//
// and each `navigation.navigate('Stats')` in a screen's file is a link to another screen. A
// screen file in mobile/src/screens that the navigator doesn't use (written by hand, or by an
// agent that forgot to register it) is reported as unlisted, so it can be added, not lost.
// Nothing here is stored: what the code says is what the app has.

export interface Screen {
  /** The route name, an identifier: `navigate('Stats')`. */
  name: string;
  /** What a person sees in the header: `options.title`, else the name. */
  title: string;
  /** The component's file, relative to the project, with /. Null when it could not be found. */
  file: string | null;
  /** The component's name, such as `TodoListScreen`. */
  component: string | null;
  /** The screens this one can open, in the order they appear in its code. */
  links: string[];
}

/** A screen file the navigator doesn't use, so the app can't open it yet. */
export interface UnlistedScreen extends Screen {
  file: string;
  /** The exported component, `FriendProfileScreen`; its route name drops `Screen`. */
  component: string;
}

export interface ScreenMap {
  /** In the navigator's order. */
  screens: Screen[];
  /** Screen files the navigator doesn't use yet, in file order. */
  unlisted: UnlistedScreen[];
  /** Entries that could not be read, said plainly instead of guessed. */
  problems: string[];
}

export function findScreens(projectDir: string, layout: ProjectLayout = PROJECT_LAYOUT): ScreenMap {
  const navigatorPath = path.join(projectDir, layout.navigator);
  if (!existsSync(navigatorPath)) return { screens: [], unlisted: [], problems: [`There is no ${layout.navigator}`] };

  const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { jsx: 4 /* ReactJSX */, allowJs: false } });
  const navigator = project.addSourceFileAtPath(navigatorPath);
  const dir = path.join(projectDir, layout.screensDir);
  if (existsSync(dir)) for (const name of readdirSync(dir)) if (/\.tsx?$/.test(name)) project.addSourceFileAtPath(path.join(dir, name));
  project.resolveSourceFileDependencies();

  const problems: string[] = [];
  const screens: Screen[] = [];
  for (const element of stackScreens(navigator)) {
    const name = stringAttribute(element.getAttribute('name'));
    if (!name) {
      problems.push(`A screen in ${layout.navigator} has no name written as a string: ${element.getText()}`);
      continue;
    }
    if (screens.some((screen) => screen.name === name)) continue;
    const component = expressionAttribute(element.getAttribute('component'));
    const source = component && Node.isIdentifier(component) ? definingFile(component) : null;
    if (!source) problems.push(`${name}: its component's file could not be found`);
    screens.push({
      name,
      title: optionsTitle(element.getAttribute('options')) ?? name,
      file: source ? relativeFile(projectDir, source.getFilePath()) : null,
      component: component && Node.isIdentifier(component) ? component.getText() : null,
      links: source ? navigateTargets(source) : [],
    });
  }

  const listed = new Set(screens.map((screen) => screen.file));
  const unlisted: UnlistedScreen[] = [];
  for (const source of project.getSourceFiles()) {
    const file = relativeFile(projectDir, source.getFilePath());
    if (source === navigator || listed.has(file) || !file.startsWith(`${layout.screensDir}/`) || !file.endsWith('.tsx')) continue;
    const component = screenComponent(source);
    const name = component?.replace(/Screen$/, '');
    if (!component || !name || screens.some((screen) => screen.name === name)) continue;
    unlisted.push({ name, title: headingOf(source) ?? words(name), file, component, links: navigateTargets(source) });
  }
  return { screens, unlisted, problems };
}

/** Every `<X.Screen ... />` in the navigator, such as `<Stack.Screen>`, in source order. */
export function stackScreens(navigator: SourceFile) {
  const elements = [
    ...navigator.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement),
    ...navigator.getDescendantsOfKind(SyntaxKind.JsxOpeningElement),
  ].filter((element) => /\.Screen$/.test(element.getTagNameNode().getText()));
  return elements.sort((a, b) => a.getStart() - b.getStart());
}

function stringAttribute(attribute: JsxAttributeLike | undefined): string | null {
  if (!attribute || !Node.isJsxAttribute(attribute)) return null;
  const value = attribute.getInitializer();
  if (value && Node.isStringLiteral(value)) return value.getLiteralText();
  if (value && Node.isJsxExpression(value)) return stringValue(value.getExpression());
  return null;
}

function expressionAttribute(attribute: JsxAttributeLike | undefined): Node | undefined {
  if (!attribute || !Node.isJsxAttribute(attribute)) return undefined;
  const value = attribute.getInitializer();
  return value && Node.isJsxExpression(value) ? value.getExpression() : undefined;
}

/** `options={{ title: 'My todos' }}`, when the title is written as a string. */
function optionsTitle(attribute: JsxAttributeLike | undefined): string | null {
  const options = expressionAttribute(attribute);
  if (!options || !Node.isObjectLiteralExpression(options)) return null;
  const title = options.getProperty('title');
  return title && Node.isPropertyAssignment(title) ? stringValue(title.getInitializer()) : null;
}

/** The file's screen component: an exported function whose name ends in `Screen`, default or named. */
function screenComponent(file: SourceFile): string | null {
  for (const [exported, declarations] of file.getExportedDeclarations()) {
    const declaration = declarations[0];
    let name: string | undefined;
    if (Node.isFunctionDeclaration(declaration)) name = exported === 'default' ? declaration.getName() : exported;
    else if (Node.isVariableDeclaration(declaration)) {
      const value = declaration.getInitializer();
      if (value && (Node.isArrowFunction(value) || Node.isFunctionExpression(value))) name = exported === 'default' ? declaration.getName() : exported;
    }
    if (name && /^[A-Z]\w*Screen$/.test(name)) return name;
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
export function words(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced[0].toUpperCase() + spaced.slice(1);
}

/** Where an identifier is defined, following an import to the file that declares it. */
function definingFile(identifier: Node): SourceFile | null {
  for (const symbol of [identifier.getSymbol()?.getAliasedSymbol(), identifier.getSymbol()]) {
    const declaration = symbol?.getDeclarations()[0];
    if (declaration && !Node.isImportSpecifier(declaration) && !Node.isImportClause(declaration)) return declaration.getSourceFile();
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

/** A file's path inside the project, with / between folders. */
function relativeFile(projectDir: string, file: string): string {
  return path.relative(projectDir, file).split(path.sep).join('/');
}
