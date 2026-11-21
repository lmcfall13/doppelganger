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
}

/** Where an element that runs no code sits, so a person can start building it. */
export interface UnbuiltTarget {
  /** The screen's route name: `Home` for HomeScreen. */
  screen: string;
  /** The text on it, which identifies it in the screen's code. */
  text: string;
  element: string;
  /** Set when the button opens a screen the app doesn't have yet: building starts by creating it. */
  missingScreen?: string;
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
}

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
    chain.push({
      name,
      handlers: Object.keys(props).filter((prop) => /^on[A-Z]/.test(prop) && typeof props[prop] === 'function'),
      label,
      text: textOf(props.children),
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

const PRESSABLE = /^(Pressable|Button|TouchableOpacity|TouchableHighlight|button)$/;

/**
 * The button the person clicked, when it runs no code: the nearest pressable element with
 * text, inside a screen component. Null when the click wasn't on such a button.
 */
export function unbuiltTarget(chain: ChainLink[]): UnbuiltTarget | null {
  const at = chain.findIndex((link) => PRESSABLE.test(link.name) && (link.text || link.label));
  if (at < 0) return null;
  const screen = chain.slice(at + 1).find((link) => /Screen$/.test(link.name) && link.name !== 'Screen');
  if (!screen) return null;
  return { screen: screen.name.replace(/Screen$/, ''), text: (chain[at].label ?? chain[at].text)!, element: chain[at].name };
}

function nameOf(type: unknown): string | null {
  if (!type) return null;
  if (typeof type === 'string') return type;
  if (typeof type === 'function' || typeof type === 'object') {
    const value = type as { displayName?: string; name?: string; render?: unknown; type?: unknown };
    return value.displayName || value.name || nameOf(value.render) || nameOf(value.type) || null;
  }
  return null;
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

    const owner = chain.slice(at + 1).find((ancestor) => sameElement.some((interaction) => interaction.component === ancestor.name));
    if (!owner) continue;
    const candidates = sameElement.filter((interaction) => interaction.component === owner.name);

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
    if (link.label === null) return false;
    // `Delete ${todo.title}` keeps "Delete": the rest of the label is data.
    return interaction.data.length > 0 ? link.label.includes(interaction.name) : link.label === interaction.name;
  }
  // Text in the code may sit beside values shown at run time, as in "Total: {count}".
  if (interaction.nameFrom === 'text') return !!link.text && (link.text === interaction.name || link.text.startsWith(`${interaction.name} `));
  return false;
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
