import { readFileSync } from 'node:fs';
import type { Graph } from '@doppelganger/extractor/schema';

export const graph: Graph = JSON.parse(readFileSync(new URL('../../../graph.json', import.meta.url), 'utf8'));

export const entry = (route: string) => {
  const id = Object.keys(graph.nodes).find(id => graph.nodes[id].entry === route);
  if (!id) throw new Error(`no handler for ${route}`);
  return id;
};
