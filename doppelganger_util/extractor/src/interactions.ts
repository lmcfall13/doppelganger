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
  /** The client's source files, as globs relative to the client folder. Default: `*.tsx` and `src/**` (.ts and .tsx). */
  sources?: string[];
  /** More attributes that name an element in this project, such as `label` on its own button. Tried after the standard ones. */
  naming?: string[];
  /**
   * How one of the project's own components that is given a handler is read.
   *
   * Left out (the to-do app's way): the press belongs to the element inside the component
   * (`<Pressable onPress={onDelete}>` in TodoItem), and it reaches whatever any place that
   * renders the component passes in.
   *
   * `'usage'`: the press belongs to the place the component is used. `<AppButton label="Pay"
   * onPress={pay} />` in the Checkout screen is the interaction, and the Pressable inside
   * AppButton that only hands `onPress` on is not listed. This is for a project with shared
   * buttons, where one element inside a component would otherwise stand for every button in the app.
   */
  components?: 'usage';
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

/** An interaction, the attribute that holds its handler, and, for one read at a place a component is used, that place. */
export interface Scanned {
  interaction: Interaction;
  attribute: JsxAttribute;
  /** Set when the interaction is a component used with a handler: the component, and the element that uses it. */
  usage?: { component: Node; element: Element };
}

export function extractInteractions(options: InteractionOptions): Interaction[] {
  const { project, appRoot } = loadClient(options);
  return scanInteractions(project, appRoot, options).map(({ interaction }) => interaction);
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
  project.addSourceFilesAtPaths((options.sources ?? ['*.tsx', 'src/**/*.{ts,tsx}']).map((glob) => `${posix(clientRoot)}/${glob}`));
  return { project, appRoot };
}

/** Every interaction, with the attribute that holds its handler. */
export function scanInteractions(project: Project, appRoot: string, options: Pick<InteractionOptions, 'naming' | 'components'> = {}): Scanned[] {
  const found: Scanned[] = [];
  const positions = new Map<string, number>();
  const sourceFiles = project.getSourceFiles().sort((a, b) => a.getFilePath().localeCompare(b.getFilePath()));
  const naming = [...NAMING_ATTRIBUTES, ...(options.naming ?? []).filter((name) => !NAMING_ATTRIBUTES.includes(name))];
  const flows = options.components === 'usage' ? handlerProps(project) : undefined;

  for (const sourceFile of sourceFiles) {
    const file = posix(path.relative(appRoot, sourceFile.getFilePath()));
    for (const attribute of sourceFile.getDescendantsOfKind(SyntaxKind.JsxAttribute)) {
      const event = attribute.getNameNode().getText();
      if (!/^on[A-Z]/.test(event)) continue;

      const owner = attribute.getParent()?.getParent();
      if (!owner || !(Node.isJsxOpeningElement(owner) || Node.isJsxSelfClosingElement(owner))) continue;

      let usage: Scanned['usage'];
      if (isRealElement(owner)) {
        if (NOT_ACTIONS.has(event)) continue;
        // A press that only hands on a handler the component was given belongs to where the component is used.
        if (flows && passesOn(attribute, flows)) continue;
      } else {
        if (!flows) continue;
        const component = componentDeclaration(owner.getTagNameNode());
        if (!component || !flows.takes(component, event)) continue;
        if (passesOn(attribute, flows)) continue;
        usage = { component, element: owner };
      }

      const component = componentOf(attribute);
      const element = owner.getTagNameNode().getText();
      const place = `${file}#${component}/${element}/${event}`;
      const position = (positions.get(place) ?? 0) + 1;
      positions.set(place, position);

      const { name, nameFrom, data } = nameOf(owner, attribute, position, naming, usage !== undefined, options.components === 'usage' || options.naming !== undefined);
      found.push({
        attribute,
        ...(usage ? { usage } : {}),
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

/** What a name refers to, following imports. */
function declarationOf(node: Node): Node | undefined {
  const symbol = node.getSymbol();
  const target = symbol?.isAlias() ? symbol.getAliasedSymbol() : symbol;
  return (target ?? symbol)?.getDeclarations()[0];
}

/** The project's own component a tag names: its function declaration, or the variable that holds it. */
export function componentDeclaration(tag: Node): Node | undefined {
  const declaration = declarationOf(tag);
  if (!declaration || declaration.getSourceFile().isInNodeModules()) return undefined;
  if (Node.isFunctionDeclaration(declaration)) return declaration;
  if (Node.isVariableDeclaration(declaration)) {
    const initializer = declaration.getInitializer();
    if (initializer && (Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer))) return declaration;
  }
  return undefined;
}

/** The function a component declaration holds. */
function functionOf(component: Node): Node | undefined {
  if (Node.isFunctionDeclaration(component)) return component;
  if (Node.isVariableDeclaration(component)) return component.getInitializer();
  return undefined;
}

/** The component a place in the code is written in: the nearest function whose name starts with a capital. */
function enclosingComponent(node: Node): Node | undefined {
  for (const ancestor of node.getAncestors()) {
    if (Node.isFunctionDeclaration(ancestor) && /^[A-Z]/.test(ancestor.getName() ?? '')) return ancestor;
    if (Node.isVariableDeclaration(ancestor) && /^[A-Z]/.test(ancestor.getName())) return ancestor;
  }
  return undefined;
}

/**
 * The prop a name inside a component stands for, if any: `onPress` from `function Button({ onPress })`,
 * or `props.onPress`. Returns the component it is a prop of and the prop's name; `rest` is true for a
 * name that gathers every prop not listed (`{ label, ...rest }`), and for `props` itself.
 */
function propOf(node: Node): { component: Node; name: string; rest: boolean } | undefined {
  if (Node.isPropertyAccessExpression(node)) {
    const object = declarationOf(node.getExpression());
    if (object && Node.isParameterDeclaration(object)) {
      const component = componentOfParameter(object);
      if (component) return { component, name: node.getName(), rest: false };
    }
    return undefined;
  }
  if (!Node.isIdentifier(node)) return undefined;
  const declaration = declarationOf(node);
  if (!declaration) return undefined;
  if (Node.isParameterDeclaration(declaration)) {
    const component = componentOfParameter(declaration);
    return component ? { component, name: '*', rest: true } : undefined;
  }
  if (!Node.isBindingElement(declaration)) return undefined;
  const pattern = declaration.getParent();
  if (!Node.isObjectBindingPattern(pattern)) return undefined;
  const parameter = pattern.getParent();
  if (!Node.isParameterDeclaration(parameter)) return undefined;
  const component = componentOfParameter(parameter);
  if (!component) return undefined;
  if (declaration.getDotDotDotToken()) return { component, name: '*', rest: true };
  return { component, name: declaration.getPropertyNameNode()?.getText() ?? declaration.getName(), rest: false };
}

/** The component whose first parameter (its props) this is. */
function componentOfParameter(parameter: Node): Node | undefined {
  const fn = parameter.getParent();
  if (!fn || !(Node.isFunctionDeclaration(fn) || Node.isArrowFunction(fn) || Node.isFunctionExpression(fn))) return undefined;
  if (fn.getParameters()[0] !== parameter) return undefined;
  const holder = Node.isFunctionDeclaration(fn) ? fn : fn.getParent();
  if (!holder) return undefined;
  const name = Node.isFunctionDeclaration(holder) ? holder.getName() : Node.isVariableDeclaration(holder) ? holder.getName() : undefined;
  return name && /^[A-Z]/.test(name) ? holder : undefined;
}

/** Which props of each of the project's components are handlers that end up on something a person presses. */
export interface HandlerProps {
  /** True when `component` hands its prop `name` on to an element's action. */
  takes(component: Node, name: string): boolean;
  /** The handler attributes inside `component` that use its prop `name`: where the press really happens. */
  inside(component: Node, name: string): JsxAttribute[];
}

/**
 * Works out, for every component of the project, which of its props reach an action of a real
 * element (`onPress={onPress}`, `onPress={() => onChange(value)}`), directly or through
 * another of the project's components (`<AppButton onPress={onRetry} />` inside StateView).
 */
export function handlerProps(project: Project): HandlerProps {
  // component -> prop name ('*' for props handed on whole, with {...rest}) -> the attributes inside that use it.
  const named = new Map<Node, Map<string, JsxAttribute[]>>();
  // component -> the elements inside it that are given all its other props with {...rest}.
  const spread = new Map<Node, Element[]>();
  const add = (component: Node, name: string, attribute: JsxAttribute) => {
    const props = named.get(component) ?? new Map<string, JsxAttribute[]>();
    const list = props.get(name) ?? [];
    if (!list.includes(attribute)) list.push(attribute);
    props.set(name, list);
    named.set(component, props);
  };
  const takes = (component: Node, name: string): boolean => {
    if (named.get(component)?.has(name)) return true;
    // A prop not listed by name goes wherever {...rest} goes: to a real element (if it is an action), or to another component that takes it.
    if (listedProps(component).has(name)) return false;
    return (spread.get(component) ?? []).some((element) => {
      if (isRealElement(element)) return /^on[A-Z]/.test(name) && !NOT_ACTIONS.has(name);
      const inner = componentDeclaration(element.getTagNameNode());
      return !!inner && inner !== component && takes(inner, name);
    });
  };

  const elements: Element[] = [];
  for (const sourceFile of project.getSourceFiles()) {
    elements.push(...sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement));
  }
  for (const element of elements) {
    for (const attribute of element.getAttributes()) {
      if (!Node.isJsxSpreadAttribute(attribute)) continue;
      const prop = propOf(attribute.getExpression());
      if (prop?.rest) spread.set(prop.component, [...(spread.get(prop.component) ?? []), element]);
    }
  }

  // Until nothing new is found: a prop used in an action of a real element, or handed to a component's handler prop.
  for (let changed = true; changed; ) {
    changed = false;
    for (const element of elements) {
      const real = isRealElement(element);
      const inner = real ? undefined : componentDeclaration(element.getTagNameNode());
      for (const attribute of element.getAttributes()) {
        if (!Node.isJsxAttribute(attribute)) continue;
        const event = attribute.getNameNode().getText();
        if (!/^on[A-Z]/.test(event)) continue;
        if (real ? NOT_ACTIONS.has(event) : !inner || !takes(inner, event)) continue;
        for (const prop of propsUsedIn(attribute)) {
          if (prop.rest || named.get(prop.component)?.get(prop.name)?.includes(attribute)) continue;
          add(prop.component, prop.name, attribute);
          changed = true;
        }
      }
    }
  }

  return { takes, inside: (component, name) => named.get(component)?.get(name) ?? [] };
}

/** The props a component lists by name in its parameter. */
function listedProps(component: Node): Set<string> {
  const fn = functionOf(component);
  const parameter = fn && (Node.isFunctionDeclaration(fn) || Node.isArrowFunction(fn) || Node.isFunctionExpression(fn)) ? fn.getParameters()[0] : undefined;
  const pattern = parameter?.getNameNode();
  const out = new Set<string>();
  if (pattern && Node.isObjectBindingPattern(pattern)) {
    for (const element of pattern.getElements()) if (!element.getDotDotDotToken()) out.add(element.getPropertyNameNode()?.getText() ?? element.getName());
  }
  return out;
}

/** The handler props of its own component that a handler attribute's code uses. Only props that hold a function count. */
function propsUsedIn(attribute: JsxAttribute): { component: Node; name: string; rest: boolean }[] {
  const initializer = attribute.getInitializer();
  if (!initializer) return [];
  const here = enclosingComponent(attribute);
  if (!here) return [];
  const out: { component: Node; name: string; rest: boolean }[] = [];
  const consider = (node: Node) => {
    const prop = propOf(node);
    if (!prop || prop.component !== here || prop.rest) return;
    // A value, such as an id a handler puts in an address, is not a handler.
    if (node.getType().getNonNullableType().getCallSignatures().length === 0) return;
    if (!out.some((item) => item.name === prop.name)) out.push(prop);
  };
  initializer.forEachDescendant((node) => {
    if (Node.isPropertyAccessExpression(node)) consider(node);
    else if (Node.isIdentifier(node) && !Node.isPropertyAccessExpression(node.getParent()) && !Node.isPropertyAssignment(node.getParent())) consider(node);
    else if (Node.isIdentifier(node) && Node.isPropertyAccessExpression(node.getParent()) && node.getParentOrThrow().getFirstChild() === node) consider(node);
  });
  return out;
}

/** True when a handler attribute uses a handler prop of the component it is written in, so the press belongs to where that component is used. */
function passesOn(attribute: JsxAttribute, flows: HandlerProps): boolean {
  const here = enclosingComponent(attribute);
  if (!here) return false;
  return propsUsedIn(attribute).some((prop) => flows.inside(here, prop.name).includes(attribute));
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
function nameOf(element: Element, attribute: JsxAttribute, position: number, naming: string[], usage: boolean, rich: boolean): { name: string; nameFrom: Interaction['nameFrom']; data: string[] } {
  const data: string[] = [];

  for (const attributeName of naming) {
    const candidate = element.getAttribute(attributeName);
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
        .join(rich ? ' ' : '')
        .replace(rich ? /\s+/g : /^$/, ' ')
        .trim();
      if (text) return { name: text, nameFrom: 'label', data };
    } else if (rich && Node.isConditionalExpression(value) && choices(value)) {
      // label={active ? 'Hide' : 'Show'}: both are its name, and which one shows is data.
      data.push(value.getCondition().getText());
      return { name: choices(value)!.join(' / '), nameFrom: 'label', data };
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
  // One of the project's own components that wraps a whole part of a page (a screen, a card) is not named by all the text in it.
  if (Node.isJsxElement(parent) && !usage) {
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

/** The texts a `condition ? 'a' : 'b'` chooses between, when every branch is plain text. */
function choices(node: Node): string[] | undefined {
  if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return node.getLiteralText().trim() ? [node.getLiteralText().trim()] : undefined;
  if (Node.isParenthesizedExpression(node)) return choices(node.getExpression());
  if (!Node.isConditionalExpression(node)) return undefined;
  const yes = choices(node.getWhenTrue());
  const no = choices(node.getWhenFalse());
  return yes && no ? [...new Set([...yes, ...no])] : undefined;
}

/** True when `node` sits inside a {…} expression somewhere below `top`. */
function insideExpression(node: Node, top: Node): boolean {
  for (const ancestor of node.getAncestors()) {
    if (ancestor === top) return false;
    if (Node.isJsxExpression(ancestor)) return true;
  }
  return false;
}
