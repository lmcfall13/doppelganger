import type { FeatureView, GraphNode } from '@doppelganger/extractor/schema';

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
