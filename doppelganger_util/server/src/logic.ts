import type { LogicDraft, LogicNode } from '@doppelganger/extractor/schema';
import { IndentationText, Node, Project, QuoteKind, SyntaxKind, type JsxOpeningElement, type JsxSelfClosingElement, type SourceFile } from 'ts-morph';

// Builds a screen's logic graph into its code. Doppelgänger owns two marked blocks in
// the screen: one in the component's body (state and button handlers) and one in its
// JSX (the buttons and values on screen). Each Build rewrites only those blocks, so
// code written anywhere else survives. A scaffold step becomes a function stub outside
// the block, written once, so what the agent puts in it survives a rebuild too.

export const LOGIC_START = '// Doppelgänger logic: start. Built from the logic graph: change the graph, not this block.';
export const LOGIC_END = '// Doppelgänger logic: end';
export const ELEMENTS_START = '{/* Doppelgänger elements: start */}';
export const ELEMENTS_END = '{/* Doppelgänger elements: end */}';
export const SCAFFOLD_TAG = '// Doppelgänger scaffold:';

export class LogicError extends Error {}

export interface BuiltLogic {
  code: string;
  /** Scaffold functions whose body is still only their description, for the agent to write. */
  emptyScaffolds: { name: string; description: string }[];
  /** The state the screen keeps, and its setter, for the agent's instructions. */
  states: { name: string; setter: string }[];
}

interface Plan {
  states: Map<string, { initial: string; setter: string }>;
  handlers: { name: string; body: string[] }[];
  scaffolds: { name: string; description: string }[];
  elements: string[];
  /** Buttons already on the screen, and the handler Build wires to each. */
  adopted: { text: string; handler: string }[];
}

/** Rewrites `source` (one screen's file) so it does what `draft` draws. */
export function buildLogic(source: string, component: string, draft: LogicDraft, linksMarker: string): BuiltLogic {
  const plan = planOf(draft);
  let code = replaceOrInsertLogic(source, component, logicBlock(plan));
  code = addScaffolds(code, plan.scaffolds);
  code = replaceOrInsertElements(code, plan.elements, linksMarker);
  code = finish(code, component, plan);
  return {
    code,
    emptyScaffolds: emptyScaffolds(code),
    states: [...plan.states].map(([name, state]) => ({ name, setter: state.setter })),
  };
}

/** Scaffold functions that still hold only their description. */
export function emptyScaffolds(code: string): { name: string; description: string }[] {
  const found: { name: string; description: string }[] = [];
  const pattern = new RegExp(`function (\\w+)\\(\\)\\s*\\{\\s*${escape(SCAFFOLD_TAG)}([^\\n]*)\\n\\s*\\}`, 'g');
  for (const match of code.matchAll(pattern)) found.push({ name: match[1], description: match[2].trim() });
  return found;
}

function planOf(draft: LogicDraft): Plan {
  const byId = new Map(draft.nodes.map((node) => [node.id, node]));
  const next = new Map<string, LogicNode[]>();
  for (const wire of draft.wires) {
    const to = byId.get(wire.to);
    if (!to || !byId.has(wire.from)) continue;
    next.set(wire.from, [...(next.get(wire.from) ?? []), to]);
  }
  // Steps run top to bottom, the way they are drawn.
  for (const list of next.values()) list.sort((a, b) => a.position.y - b.position.y);

  const states = new Map<string, { initial: string; setter: string }>();
  const stateOf = (node: LogicNode) => {
    const name = identifier(node.state ?? '', 'value');
    if (!states.has(name)) {
      const initial = node.change === 'toggle' ? 'false' : node.change === 'set to' ? "''" : '0';
      states.set(name, { initial, setter: `set${pascal(name)}` });
    }
    return { name, ...states.get(name)! };
  };

  const used = new Set<string>();
  const unique = (base: string) => {
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}${i}`;
    used.add(name);
    return name;
  };

  // Scaffold functions get their names first, so every button that runs one calls the same name.
  const scaffoldNames = new Map<string, string>();
  const scaffolds: Plan['scaffolds'] = [];
  for (const node of draft.nodes.filter((n) => n.kind === 'scaffold').sort(byPosition)) {
    const description = (node.text ?? '').trim() || 'Do something';
    const name = unique(identifier(description.split(/\s+/).slice(0, 4).join(' '), 'doStep'));
    scaffoldNames.set(node.id, name);
    scaffolds.push({ name, description });
  }
  // Every state a node names is declared, even one nothing sets yet.
  for (const node of draft.nodes) if (node.kind === 'setState' || node.kind === 'show') stateOf(node);

  const handlers: Plan['handlers'] = [];
  const elements: string[] = [];
  const adopted: Plan['adopted'] = [];
  for (const node of [...draft.nodes].sort(byPosition)) {
    if (node.kind === 'button') {
      const text = (node.text ?? '').trim() || 'Button';
      const handler = unique(`on${pascal(identifier(text, 'button'))}Press`);
      handlers.push({ name: handler, body: stepsFrom(node.id, next, stateOf, scaffoldNames) });
      if (node.existing) {
        adopted.push({ text, handler });
        continue;
      }
      elements.push(
        `<Pressable onPress={${handler}} style={{ paddingVertical: 14, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#8b5cf6' }}>`,
        `  <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>${jsxText(text)}</Text>`,
        `</Pressable>`,
      );
    } else if (node.kind === 'show') {
      const state = stateOf(node);
      elements.push(`<Text style={{ fontSize: 18 }}>${jsxText(state.name)}: {String(${state.name})}</Text>`);
    }
  }
  if (draft.nodes.some((node) => node.kind === 'navigate' && !node.screen)) throw new LogicError('A Go to screen node has no screen chosen');
  return { states, handlers, scaffolds, elements, adopted };
}

/** The statements a button runs: every step wired after it, in order, each once. */
function stepsFrom(
  start: string,
  next: Map<string, LogicNode[]>,
  stateOf: (node: LogicNode) => { name: string; setter: string },
  scaffoldNames: Map<string, string>,
): string[] {
  const body: string[] = [];
  const seen = new Set<string>([start]);
  const visit = (id: string) => {
    for (const node of next.get(id) ?? []) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      if (node.kind === 'setState') {
        const { setter } = stateOf(node);
        const change =
          node.change === 'subtract 1'
            ? '(value) => value - 1'
            : node.change === 'toggle'
              ? '(value) => !value'
              : node.change === 'set to'
                ? quote(node.value ?? '')
                : '(value) => value + 1';
        body.push(`${setter}(${change});`);
      } else if (node.kind === 'scaffold') {
        body.push(`${scaffoldNames.get(node.id)}();`);
      } else if (node.kind === 'navigate' && node.screen) {
        body.push(`navigation.navigate(${quote(node.screen)});`);
      }
      visit(node.id);
    }
  };
  visit(start);
  return body;
}

function logicBlock(plan: Plan): string[] {
  const lines = [LOGIC_START];
  for (const [name, state] of plan.states) lines.push(`const [${name}, ${state.setter}] = useState(${state.initial});`);
  for (const handler of plan.handlers) {
    lines.push(`function ${handler.name}() {`, ...handler.body.map((line) => `  ${line}`), '}');
  }
  lines.push(LOGIC_END);
  return lines;
}

function replaceOrInsertLogic(source: string, component: string, block: string[]): string {
  const start = source.indexOf(LOGIC_START);
  const end = source.indexOf(LOGIC_END);
  if (start >= 0 && end > start) {
    const lineStart = source.lastIndexOf('\n', start) + 1;
    const indent = source.slice(lineStart, start);
    const lineEnd = source.indexOf('\n', end);
    return source.slice(0, lineStart) + indented(block, indent) + source.slice(lineEnd < 0 ? source.length : lineEnd + 1);
  }
  const opening = new RegExp(`export function ${component}\\(([^()]*)\\)\\s*(:[^{]*)?\\{[^\\n]*\\n`).exec(source);
  if (!opening) throw new LogicError(`Could not find \`export function ${component}(…)\`, so the logic was not built`);
  const at = opening.index + opening[0].length;
  return source.slice(0, at) + indented(block, '  ') + source.slice(at);
}

function addScaffolds(source: string, scaffolds: Plan['scaffolds']): string {
  const missing = scaffolds.filter((s) => !new RegExp(`function ${s.name}\\(`).test(source));
  if (!missing.length) return source;
  const end = source.indexOf(LOGIC_END);
  const lineStart = source.lastIndexOf('\n', end) + 1;
  const indent = source.slice(lineStart, end);
  const lineEnd = source.indexOf('\n', end) + 1;
  const stubs = missing.flatMap((s) => [`function ${s.name}() {`, `  ${SCAFFOLD_TAG} ${s.description.replace(/\n/g, ' ')}`, '}']);
  return source.slice(0, lineEnd) + indented(stubs, indent) + source.slice(lineEnd);
}

function replaceOrInsertElements(source: string, elements: string[], linksMarker: string): string {
  const block = [ELEMENTS_START, ...elements, ELEMENTS_END];
  const start = source.indexOf(ELEMENTS_START);
  const end = source.indexOf(ELEMENTS_END);
  if (start >= 0 && end > start) {
    const lineStart = source.lastIndexOf('\n', start) + 1;
    const indent = source.slice(lineStart, start);
    const lineEnd = source.indexOf('\n', end);
    return source.slice(0, lineStart) + indented(block, indent) + source.slice(lineEnd < 0 ? source.length : lineEnd + 1);
  }
  const at = source.indexOf(linksMarker);
  if (at < 0) throw new LogicError('The screen no longer has the line new links go above, so its elements have nowhere to go');
  const lineStart = source.lastIndexOf('\n', at) + 1;
  return source.slice(0, lineStart) + indented(block, source.slice(lineStart, at)) + source.slice(lineStart);
}

/** Wires each adopted button to its handler, and adds the imports the blocks use. */
function finish(source: string, component: string, plan: Plan): string {
  const project = new Project({
    useInMemoryFileSystem: true,
    manipulationSettings: { quoteKind: QuoteKind.Single, indentationText: IndentationText.TwoSpaces },
  });
  const file = project.createSourceFile('screen.tsx', source);
  for (const { text, handler } of plan.adopted) adopt(file, component, text, handler);
  ensureImports(file, plan.states.size > 0);
  return file.getFullText();
}

/**
 * Points the onPress of the button that reads `text` at `handler`. The button is found by its
 * fixed text, outside Doppelgänger's own elements block. It must be exactly one button.
 */
function adopt(file: SourceFile, component: string, text: string, handler: string) {
  const fn = file.getFunction(component);
  if (!fn) throw new LogicError(`Could not find \`${component}\``);
  const elements = [...fn.getDescendantsOfKind(SyntaxKind.JsxOpeningElement), ...fn.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement)];
  const matches = elements.filter((element) => PRESSABLE.test(element.getTagNameNode().getText()) && elementText(element) === text);
  if (matches.length === 0) throw new LogicError(`Could not find a button reading "${text}" on the screen, so it was not wired`);
  if (matches.length > 1) throw new LogicError(`More than one button reads "${text}", so Doppelgänger can't tell which to wire`);
  const element = matches[0];
  const existing = element.getAttribute('onPress');
  if (existing && Node.isJsxAttribute(existing)) existing.setInitializer(`{${handler}}`);
  else element.addAttribute({ name: 'onPress', initializer: `{${handler}}` });
}

const PRESSABLE = /^(Pressable|Button|TouchableOpacity|TouchableHighlight)$/;

/** A button's fixed text: its title or label, or the text written inside it, as the extractor names it. */
function elementText(element: JsxOpeningElement | JsxSelfClosingElement): string {
  for (const name of ['title', 'accessibilityLabel']) {
    const attribute = element.getAttribute(name);
    const initializer = attribute && Node.isJsxAttribute(attribute) ? attribute.getInitializer() : undefined;
    if (initializer && Node.isStringLiteral(initializer)) return initializer.getLiteralText().trim();
  }
  const parent = element.getParent();
  if (!Node.isJsxElement(parent)) return '';
  return parent
    .getDescendantsOfKind(SyntaxKind.JsxText)
    .filter((child) => !child.getAncestors().some((ancestor) => Node.isJsxExpression(ancestor) && parent.containsRange(ancestor.getPos(), ancestor.getEnd())))
    .map((child) => child.getLiteralText().trim())
    .filter(Boolean)
    .join(' ');
}

function ensureImports(file: SourceFile, needsState: boolean) {
  const ensure = (module: string, names: string[]) => {
    const existing = file.getImportDeclaration((d) => d.getModuleSpecifierValue() === module && !d.isTypeOnly());
    const have = new Set(existing?.getNamedImports().map((n) => n.getName()) ?? []);
    const add = names.filter((name) => !have.has(name));
    if (!add.length) return;
    if (existing) existing.addNamedImports(add);
    else file.insertImportDeclaration(0, { namedImports: add, moduleSpecifier: module });
  };
  if (needsState) ensure('react', ['useState']);
  ensure('react-native', ['Pressable', 'Text']);
}

const byPosition = (a: LogicNode, b: LogicNode) => a.position.y - b.position.y || a.position.x - b.position.x;

const indented = (lines: string[], indent: string) => lines.map((line) => `${indent}${line}`).join('\n') + '\n';

/** "save the habit" → "saveTheHabit". Falls back when nothing usable is left. */
export function identifier(text: string, fallback: string): string {
  const words = text
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  const name = words.map((word, i) => (i === 0 ? word[0].toLowerCase() + word.slice(1) : word[0].toUpperCase() + word.slice(1))).join('');
  return /^[a-z]/.test(name) ? name : fallback;
}

const pascal = (name: string) => name[0].toUpperCase() + name.slice(1);
const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const jsxText = (text: string) => text.replace(/[{}<>]/g, (ch) => `{'${ch}'}`);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
