import type { Interaction } from '@doppelganger/extractor/schema';

// Inspecting an object in the running app: find what made the element under the
// pointer, then match it to the interactions parsed from the app's code.

/** One step up from an element: a component or element React rendered, with its handlers and fixed text. */
export interface ChainLink {
  name: string;
  /** Props holding a function whose name starts with `on`, such as `onPress`. */
  handlers: string[];
  /** The first text among title, accessibilityLabel, aria-label and placeholder. */
  label: string | null;
  /** The text inside it, as in <button>Send</button> or <Pressable><Text>Send</Text></Pressable>. */
  text: string | null;
  /**
   * The component whose code wrote this element, as React records it in development: for
   * `<AppButton onPress={pay} />` written in Checkout, that is Checkout, however many components
   * sit between them on the page. Null when React recorded none; left out when it can't be read.
   */
  owner?: string | null;
  /** Every piece of text the element was given as a prop (`label="Pay"`, `title="Save"`), for a project whose own button takes its name that way. */
  labels?: string[];
}

export interface InspectedObject {
  component: string;
  element: string;
  name: string;
  /** What can be done to it, one interaction per event, such as onPress. */
  actions: Interaction[];
}

const NAMING_PROPS = ['title', 'accessibilityLabel', 'aria-label', 'placeholder'];

interface Fiber {
  type: unknown;
  memoizedProps?: Record<string, unknown> | null;
  return: Fiber | null;
  /** In development, the component whose render made this element. */
  _debugOwner?: { type?: unknown; name?: unknown } | null;
}

/** Props that hold text but never a name a person reads. */
const NOT_LABELS = new Set(['className', 'style', 'id', 'testID', 'nativeID', 'key', 'href', 'role', 'accessibilityRole', 'type', 'variant', 'icon', 'name', 'value', 'keyboardType', 'placeholderTextColor', 'color']);

/**
 * Walks up from a DOM element through what React recorded about it. In development
 * React keeps that record on the element under a key starting with `__reactFiber$`.
 * That key is internal to React, so this only works while the app runs in development.
 */
export function readChain(element: Element): ChainLink[] {
  const key = Object.keys(element).find((candidate) => candidate.startsWith('__reactFiber$'));
  let fiber = key ? ((element as unknown as Record<string, Fiber>)[key] ?? null) : null;
  const chain: ChainLink[] = [];
  for (let depth = 0; fiber && depth < 80; depth++, fiber = fiber.return) {
    const name = nameOf(fiber.type);
    if (!name) continue;
    const props = fiber.memoizedProps ?? {};
    const label = NAMING_PROPS.map((prop) => props[prop]).find((value): value is string => typeof value === 'string') ?? null;
    const debugOwner = fiber._debugOwner;
    chain.push({
      name,
      handlers: Object.keys(props).filter((prop) => /^on[A-Z]/.test(prop) && typeof props[prop] === 'function'),
      label,
      text: textOf(props.children),
      // Left out when React keeps no record of owners (a production build), so the older rule is used.
      ...('_debugOwner' in fiber ? { owner: debugOwner ? (nameOf(debugOwner.type) ?? (typeof debugOwner.name === 'string' ? plainName(debugOwner.name) : null)) : null } : {}),
      labels: Object.entries(props).flatMap(([prop, value]) => (typeof value === 'string' && value.trim() && !NOT_LABELS.has(prop) ? [value.trim()] : [])),
    });
  }
  return chain;
}

/** Every piece of text in a React children tree, joined the way the extractor joins JSX text. */
function textOf(children: unknown): string | null {
  const parts: string[] = [];
  const visit = (node: unknown, depth: number) => {
    if (depth > 8 || node === null || node === undefined || typeof node === 'boolean') return;
    if (typeof node === 'string' || typeof node === 'number') return void parts.push(String(node).trim());
    if (Array.isArray(node)) return node.forEach((child) => visit(child, depth + 1));
    if (typeof node === 'object' && 'props' in node) visit((node as { props?: { children?: unknown } }).props?.children, depth + 1);
  };
  visit(children, 0);
  const text = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ');
  return text || null;
}

function nameOf(type: unknown): string | null {
  if (!type) return null;
  if (typeof type === 'string') return type;
  if (typeof type === 'function' || typeof type === 'object') {
    const value = type as { displayName?: string; name?: string; render?: unknown; type?: unknown };
    const name = value.displayName || value.name || nameOf(value.render) || nameOf(value.type) || null;
    return name && plainName(name);
  }
  return null;
}

/**
 * Expo Router renames a screen to `RegisterScreen(./(auth)/register.tsx)`, adding the file
 * it came from. The code, and so the interactions, say `RegisterScreen`.
 */
export function withoutRoute(name: string): string {
  return name.replace(/\(\.\/.*\)$/, '') || name;
}

/**
 * A component's name as the code writes it. Two libraries rename what React sees: Expo Router adds
 * the file (`Login(./login.tsx)`), and NativeWind wraps an element it styles (`CssInterop.Pressable`
 * for a `<Pressable className=…>`). The code, and so the interactions, say `Login` and `Pressable`.
 */
export function plainName(name: string): string {
  return withoutRoute(name).replace(/^CssInterop\./, '') || name;
}

/**
 * The object an element belongs to, and its actions. Usually one object; more when
 * two elements in a component can't be told apart, and none when the element isn't
 * part of any interaction in the code.
 */
export function matchObjects(chain: ChainLink[], interactions: Interaction[]): InspectedObject[] {
  for (let at = 0; at < chain.length; at++) {
    const link = chain[at];
    const sameElement = interactions.filter((interaction) => interaction.element === link.name && link.handlers.includes(interaction.event));
    if (sameElement.length === 0) continue;

    let candidates: Interaction[];
    if (link.owner !== undefined) {
      // React says whose code wrote this element, so only that component's interactions can be it. An
      // element inside a shared button (the Pressable in AppButton) has none: the walk goes on up to
      // the button itself, which the screen wrote.
      candidates = link.owner === null ? [] : sameElement.filter((interaction) => interaction.component === link.owner);
      if (candidates.length === 0) continue;
    } else {
      const owner = chain.slice(at + 1).find((ancestor) => sameElement.some((interaction) => interaction.component === ancestor.name));
      if (!owner) continue;
      candidates = sameElement.filter((interaction) => interaction.component === owner.name);
    }

    // Prefer objects whose fixed text matches what is on screen; otherwise objects named by their handler or position.
    const strong = candidates.filter((interaction) => textMatches(interaction, link));
    const weak = candidates.filter((interaction) => interaction.nameFrom === 'handler' || interaction.nameFrom === 'position');
    const chosen = strong.length > 0 ? strong : weak;
    if (chosen.length === 0) continue;

    const objects = new Map<string, InspectedObject>();
    for (const interaction of chosen) {
      const object = objects.get(interaction.name) ?? { component: interaction.component, element: interaction.element, name: interaction.name, actions: [] };
      object.actions.push(interaction);
      objects.set(interaction.name, object);
    }
    return [...objects.values()].map((object) => ({ ...object, actions: object.actions.sort((a, b) => (a.event < b.event ? -1 : 1)) }));
  }
  return [];
}

/**
 * Whether an element, by what React rendered it from, triggers any of `wanted`. It is
 * matched against all of the app's interactions, as Inspect does, so a row's Delete
 * button is not mistaken for the row's toggle, which is named only by its handler.
 */
export function triggers(chain: ChainLink[], all: Interaction[], wanted: Interaction[]): boolean {
  const keys = new Set(wanted.map((interaction) => interaction.key));
  return matchObjects(chain, all).some((object) => object.actions.some((action) => keys.has(action.key)));
}

/**
 * Inspect in reverse: the elements in the app that trigger a feature and can be seen
 * now. Screens the app has left stay in the page, hidden, so only visible elements
 * count. Only the outermost element of each match is kept.
 */
export function findTriggerElements(doc: Document, all: Interaction[], wanted: Interaction[]): Element[] {
  if (wanted.length === 0 || !doc.body) return [];
  const hits = Array.from(doc.body.querySelectorAll('*')).filter((element) => triggers(readChain(element), all, wanted));
  return hits.filter((element) => !hits.some((other) => other !== element && other.contains(element))).filter(isVisible);
}

function isVisible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const view = element.ownerDocument.defaultView;
  if (view && (rect.bottom <= 0 || rect.right <= 0 || rect.top >= view.innerHeight || rect.left >= view.innerWidth)) return false;
  const check = (element as Element & { checkVisibility?: (options?: object) => boolean }).checkVisibility;
  return check ? check.call(element, { checkOpacity: true, checkVisibilityCSS: true }) : true;
}

function textMatches(interaction: Interaction, link: ChainLink): boolean {
  if (interaction.nameFrom === 'label') {
    const labels = [...(link.label === null ? [] : [link.label]), ...(link.labels ?? [])];
    if (labels.length === 0) return false;
    // A name the code picks between (`active ? 'Hide' : 'Show'`) is written `Hide / Show`: either one is it.
    const alternatives = interaction.name.split(' / ');
    // `Delete ${todo.title}` keeps "Delete": the rest of the label is data, so the name's words only have to be there, in order.
    return labels.some((label) => alternatives.some((name) => (interaction.data.length > 0 ? label.includes(name) || wordsInOrder(name, label) : label === name)));
  }
  // Text in the code may sit beside values shown at run time, as in "Total: {count}".
  if (interaction.nameFrom === 'text') return !!link.text && (link.text === interaction.name || link.text.startsWith(`${interaction.name} `));
  return false;
}

/** True when every word of `name` is in `label`, in the same order: "Charge and bill" in "Charge $25 and bill". */
function wordsInOrder(name: string, label: string): boolean {
  let from = 0;
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const at = label.indexOf(word, from);
    if (at === -1) return false;
    from = at + word.length;
  }
  return true;
}

const PLAIN: Record<string, string> = {
  onPress: 'press',
  onLongPress: 'long press',
  onClick: 'click',
  onDoubleClick: 'double click',
  onSubmitEditing: 'submit with Enter',
  onSubmit: 'submit',
};

/** An event in words, such as "press" for onPress. */
export function plainEvent(event: string): string {
  return PLAIN[event] ?? event.replace(/^on/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
}
