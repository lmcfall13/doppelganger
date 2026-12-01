import type { FeatureKey } from '@doppelganger/extractor/schema';
import type { Citation } from './chat/citations';

// Messages between parts of the page that don't share React state: the agent panel
// sits beside the Workstation, not inside it. Server commands arrive here too.

export interface BusMessages {
  /** Open this feature or scope and light up these nodes and edges once. */
  cite: Citation;
  /** The server asks the page to open a feature and look for its button in the app. */
  'show-feature': { id: string; key: FeatureKey };
  /** The user approved a proposal: the agent is told, so it can change the code. */
  approved: { id: string; feature: FeatureKey | null };
  /** The server asks the page to open a scope the agent set (set_scope). */
  'show-scope': { id: string; scope: string; stay?: boolean };
}

type Listener<K extends keyof BusMessages> = (message: BusMessages[K]) => void;

const listeners = new Map<keyof BusMessages, Set<Listener<never>>>();

export function publish<K extends keyof BusMessages>(name: K, message: BusMessages[K]) {
  for (const listener of listeners.get(name) ?? []) (listener as Listener<K>)(message);
}

export function subscribe<K extends keyof BusMessages>(name: K, listener: Listener<K>): () => void {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name)!.add(listener as Listener<never>);
  return () => listeners.get(name)!.delete(listener as Listener<never>);
}
