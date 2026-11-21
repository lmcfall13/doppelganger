import { realpathSync } from 'node:fs';
import path from 'node:path';
import { Node, Project, SyntaxKind, type JsxAttribute, type JsxOpeningElement, type JsxSelfClosingElement } from 'ts-morph';
import type { Interaction } from './schema';

// Finds what a person can do in the app, from its source. Each interaction gets
// a key made only of things written in the code, so a todo's title or a list's
// length never changes it.
//
//   <file>#<Component>/<Element>[<name>]/<event>
//   mobile/src/components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress

export interface InteractionOptions {
  /** Absolute path of the repository. */
  repoRoot: string;
  /** The app's folder, relative to repoRoot. Keys' files are relative to it. */
  root: string;
  /** The client package under root, with its own tsconfig.json. */
  client: string;
}

/** Events that report state or typing, not an action a person takes on an object. */
export const NOT_ACTIONS: ReadonlySet<string> = new Set([
  'onBlur',
  'onChange',
  'onChangeText',
  'onContentSizeChange',
  'onError',
  'onFocus',
  'onInput',
  'onLayout',
  'onLoad',
  'onScroll',
]);

/** Attributes that name an element, best first. */
const NAMING_ATTRIBUTES = ['title', 'accessibilityLabel', 'aria-label', 'placeholder'];

type Element = JsxOpeningElement | JsxSelfClosingElement;

export function extractInteractions(options: InteractionOptions): Interaction[] {
  const { project, appRoot } = loadClient(options);
  return scanInteractions(project, appRoot).map(({ interaction }) => interaction);
}

/** Loads the client's source, including the .ts files its components call. */
export function loadClient(options: InteractionOptions): { project: Project; appRoot: string } {
  // The file search is case-sensitive, and a shell can spell a folder in another case.
  const appRoot = realpathSync.native(path.resolve(options.repoRoot, options.root));
  const clientRoot = path.join(appRoot, options.client);
  const project = new Project({
    tsConfigFilePath: path.join(clientRoot, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: true,
  });
  project.addSourceFilesAtPaths([`${posix(clientRoot)}/*.tsx`, `${posix(clientRoot)}/src/**/*.{ts,tsx}`]);
  return { project, appRoot };
}

/** Every interaction, with the attribute that holds its handler. */
export function scanInteractions(project: Project, appRoot: string): { interaction: Interaction; attribute: JsxAttribute }[] {
  const found: { interaction: Interaction; attribute: JsxAttribute }[] = [];
  const positions = new Map<string, number>();
  const sourceFiles = project.getSourceFiles().sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()));

  for (const sourceFile of sourceFiles) {
    const file = posix(path.relative(appRoot, sourceFile.getFilePath()));
    for (const attribute of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) {
      const event = attribute.getNameNode().getText();
      if (!/^on[A-Z]/.test(event) || NOT_ACTIONS.has(event)) continue;

      const owner = attribute.getParent()?.getParent();
      if (!owner || !(Node.isJsxOpeningElement(owner) || Node.isJsxSelfClosingElement(owner))) continue;
      if (!isRealElement(owner)) continue;

      const component = componentOf(attribute);
      const element = owner.getTagNameNode().getText();
      const place = `${file}#${component}/${element}/${event}`;
      const position = (positions.get(place) ?? 0) + 1;
      positions.set(place, position);

      const { name, nameFrom, data } = nameOf(owner, attribute, position);
      found.push({
        attribute,
        interaction: {
          key: `${file}#${component}/${element}[${name}]/${event}`,
          file,
          line: attribute.getStartLineNumber(),
          component,
          element,
          name,
          nameFrom,
          event,
          data,
        },
      });
    }
  }

  // Two elements that read the same get ~2, as graph IDs do, in source order.
  const seen = new Map<string, number>();
  for (const { interaction } of found) {
    const count = (seen.get(interaction.key) ?? 0) + 1;
    seen.set(interaction.key, count);
    if (count > 1) interaction.key += `~${count}`;
  }
  return found.sort((a, b) => (a.interaction.key < b.interaction.key ? -1 : a.interaction.key > b.interaction.key ? 1 : 0));
}

function posix(file: string): string {
  return file.split(path.sep).join('/').replace(/\\/g, '/');
}

// A lowercase tag is a web element. Otherwise the tag has to be declared outside
// the repo: <TodoItem onDelete={...}> only passes a function on to its own elements.
function isRealElement(element: Element): boolean {
  const tag = element.getTagNameNode();
  const text = tag.getText();
  if (/^[a-z]/.test(text)) return true;

  const symbol = tag.getSymbol();
  const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
  const declarations = target?.getDeclarations() ?? [];
  if (declarations.length > 0) {
    return declarations.every((declaration) => declaration.getSourceFile().isInNodeModules());
  }

  // Types that did not resolve: fall back to where the import points.
  const root = text.split('.')[0];
  const imported = element
    .getSourceFile()
    .getImportDeclarations()
    .find((declaration) =>
      declaration.getDefaultImport()?.getText() === root ||
      declaration.getNamespaceImport()?.getText() === root ||
      declaration.getNamedImports().some((named) => (named.getAliasNode() ?? named.getNameNode()).getText() === root),
    );
  return imported !== undefined && !imported.getModuleSpecifierValue().startsWith('.');
}

function componentOf(attribute: JsxAttribute): string {
  for (const ancestor of attribute.getAncestors()) {
    if (Node.isFunctionDeclaration(ancestor) || Node.isClassDeclaration(ancestor)) {
      const name = ancestor.getName();
      if (name && /^[A-Z]/.test(name)) return name;
    }
    if (Node.isVariableDeclaration(ancestor) && /^[A-Z]/.test(ancestor.getName())) return ancestor.getName();
  }
  return path.basename(attribute.getSourceFile().getFilePath()).replace(/\.tsx$/, '');
}

// The fixed text that names an element. Anything computed goes in `data`.
function nameOf(element: Element, attribute: JsxAttribute, position: number): { name: string; nameFrom: Interaction['nameFrom']; data: string[] } {
  const data: string[] = [];

  for (const naming of NAMING_ATTRIBUTES) {
    const candidate = element.getAttribute(naming);
    if (!candidate || !Node.isJsxAttribute(candidate)) continue;
    const initializer = candidate.getInitializer();
    if (!initializer) continue;
    const value = Node.isJsxExpression(initializer) ? initializer.getExpression() : initializer;
    if (!value) continue;

    if (Node.isStringLiteral(value) || Node.isNoSubstitutionTemplateLiteral(value)) {
      const text = value.getLiteralText().trim();
      if (text) return { name: text, nameFrom: 'label', data };
    } else if (Node.isTemplateExpression(value)) {
      data.push(...value.getTemplateSpans().map((span) => span.getExpression().getText()));
      const text = [value.getHead().getLiteralText(), ...value.getTemplateSpans().map((span) => span.getLiteral().getLiteralText())]
        .join('')
        .trim();
      if (text) return { name: text, nameFrom: 'label', data };
    } else {
      data.push(value.getText());
    }
  }

  const parent = element.getParent();
  if (Node.isJsxElement(parent)) {
    const text = parent
      .getJsxChildren()
      .filter(Node.isJsxText)
      .map((child) => child.getLiteralText().trim())
      .filter(Boolean)
      .join(' ');
    if (text) return { name: text, nameFrom: 'text', data };
  }

  const initializer = attribute.getInitializer();
  const handler = initializer && Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
  if (handler && Node.isIdentifier(handler)) return { name: handler.getText(), nameFrom: 'handler', data };

  // Fixed text nested inside, as in <Pressable><Text>Today</Text></Pressable>. Checked last, so
  // an element named any other way keeps its key. Text shown only sometimes ({done && <Text>✓</Text>}) is not a name.
  if (Node.isJsxElement(parent)) {
    const text = parent
      .getDescendantsOfKind(SyntaxKind.JsxText)
      .filter((child) => !insideExpression(child, parent))
      .map((child) => child.getLiteralText().trim())
      .filter(Boolean)
      .join(' ');
    if (text) return { name: text, nameFrom: 'text', data };
  }

  return { name: `#${position}`, nameFrom: 'position', data };
}

/** True when `node` sits inside a {…} expression somewhere below `top`. */
function insideExpression(node: Node, top: Node): boolean {
  for (const ancestor of node.getAncestors()) {
    if (ancestor === top) return false;
    if (Node.isJsxExpression(ancestor)) return true;
  }
  return false;
}
