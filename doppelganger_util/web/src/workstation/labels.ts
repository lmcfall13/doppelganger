import type { FeatureView, GraphNode } from '@doppelganger/extractor/schema';
import { plainEvent } from './inspect';

/** What to call a node on screen: the route for handlers, otherwise the function name. */
export function nodeLabel(id: string, node: GraphNode | undefined): string {
  if (node?.entry) return node.entry;
  let name = id.slice(id.indexOf('#') + 1);
  if (node?.owner && name.startsWith(`${node.owner}.`)) name = name.slice(node.owner.length + 1);
  return name.replace(/›.*$/, '') || name;
}

export function fileRef(node: GraphNode): string {
  const [a, b] = node.lines;
  return b && b !== a ? `${node.file}:${a}–${b}` : `${node.file}:${a}`;
}

/** What a feature's chip says: its description, or the name of what triggers it, or the key. */
export function featureLabel(feature: FeatureView): string {
  return feature.description || feature.triggers[0]?.name || feature.key;
}

/** Why a feature has no server code: it doesn't reach the server, or its requests couldn't be read. */
export function noServerReason(feature: FeatureView): string {
  return feature.unresolved.length ? "Its requests couldn't be read" : "Doesn't reach the server";
}

export interface FeatureFacts {
  title: string;
  described: boolean;
  key: string;
  /** Each trigger as "object · action", such as "Log in · press". */
  runsOn: string[];
  routes: string[];
  tables: string[];
  tests: number;
  /** What to say when there is no server code. */
  noServer: string;
  /** Only what applies: not saved yet, gone from the code, requests that couldn't be read. */
  notes: string[];
}

/** What the card under the phone says about the open feature. */
export function featureFacts(feature: FeatureView): FeatureFacts {
  const notes: string[] = [];
  if (feature.status === 'new') notes.push('Not saved yet: no description or tests have been written for it.');
  if (feature.status === 'stale') notes.push("What triggered it is no longer in the app's code.");
  if (feature.unresolved.length) {
    const count = feature.unresolved.length;
    notes.push(`${count} request${count === 1 ? '' : 's'} could not be read: ${feature.unresolved[0].why}.`);
  }
  return {
    title: feature.description || 'No description yet',
    described: !!feature.description,
    key: feature.key,
    runsOn: feature.triggers.map((trigger) => `${trigger.name} · ${plainEvent(trigger.event)}`),
    routes: feature.routes,
    tables: feature.tables,
    tests: feature.tests.length,
    noServer: noServerReason(feature),
    notes,
  };
}
