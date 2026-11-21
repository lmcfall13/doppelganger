import { featureSubgraph, mergePaths } from '@doppelganger/extractor/queries';

export { mergePaths };
import type { Feature, FeatureFile, FeatureKey, FeatureView, Graph, Interaction, InteractionRoutes, RouteProblem } from '@doppelganger/extractor/schema';
import { emptyFeature, type FeatureStore } from './featureStore';

/**
 * Merges what the source says today with what is saved. Interactions that run the
 * same named function become one feature. A saved record is never dropped.
 */
/** What a feature's tables are worked out from: the graph, and the tables each of its functions touches. */
export interface TableContext {
  graph: Graph;
  tables: Record<string, string[]>;
}

export function buildFeatureView(interactions: InteractionRoutes[], file: FeatureFile, context?: TableContext): FeatureView[] {
  const groups = new Map<FeatureKey, InteractionRoutes[]>();
  for (const found of interactions) {
    const key = found.handler ?? found.key;
    groups.set(key, [...(groups.get(key) ?? []), found]);
  }
  const keys = [...new Set([...groups.keys(), ...Object.keys(file.features)])];
  return keys.sort(byText).map((key) => {
    const triggers = [...(groups.get(key) ?? [])].sort((a, b) => byText(a.key, b.key));
    const saved = { ...emptyFeature(), ...file.features[key] };
    const routes = [...new Set(triggers.flatMap((trigger) => trigger.routes))].sort(byText);
    return {
      key,
      status: triggers.length === 0 ? 'stale' : file.features[key] ? 'current' : 'new',
      handler: triggers[0]?.handler ?? null,
      triggers: triggers.map(interactionOf),
      description: saved.description,
      tests: saved.tests,
      layout: saved.layout,
      routes,
      unresolved: distinct(triggers.flatMap((trigger) => trigger.unresolved)),
      tables: context ? tablesOf(context, routes) : [],
      client: mergePaths(triggers.map((trigger) => trigger.client)),
    };
  });
}


function tablesOf(context: TableContext, routes: string[]): string[] {
  const tables = new Set<string>();
  for (const node of featureSubgraph(context.graph, routes)) for (const table of context.tables[node] ?? []) tables.add(table);
  return [...tables].sort(byText);
}

function interactionOf(found: InteractionRoutes): Interaction {
  const { key, file, line, component, element, name, nameFrom, event, data } = found;
  return { key, file, line, component, element, name, nameFrom, event, data };
}

function distinct(problems: RouteProblem[]): RouteProblem[] {
  const seen = new Map<string, RouteProblem>();
  for (const problem of problems) seen.set(`${problem.file}:${problem.line}:${problem.why}`, problem);
  return [...seen.values()];
}

function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface FeatureService {
  view(): FeatureView[];
  /** The view as the text sent to the page. */
  current(): string;
  has(key: FeatureKey): boolean;
  /** Re-reads the source. Tells subscribers only when the view changed. */
  refresh(): void;
  update(key: FeatureKey, patch: Partial<Feature>): FeatureView;
  subscribe(listener: (json: string) => void): () => void;
}

export function createFeatureService(options: {
  interactions: () => InteractionRoutes[];
  /** The graph and each function's tables, read again on every refresh. */
  context?: () => TableContext;
  store: FeatureStore;
  log?: (message: string) => void;
}): FeatureService {
  const log = options.log ?? console.log;
  const listeners = new Set<(json: string) => void>();
  let interactions: InteractionRoutes[] = [];
  let context: TableContext | undefined;
  let text = '';

  function view() {
    return buildFeatureView(interactions, options.store.read(), context);
  }

  function publish() {
    const next = JSON.stringify(view());
    if (next === text) return;
    text = next;
    for (const listener of listeners) listener(next);
  }

  const service: FeatureService = {
    view,
    current: () => text,
    has: (key) => view().some((feature) => feature.key === key),
    refresh() {
      try {
        interactions = options.interactions();
        context = options.context?.();
      } catch (error) {
        // Mid-edit code can fail to parse. Keep the last good list.
        log(`could not read the app's interactions: ${error instanceof Error ? error.message : error}`);
      }
      publish();
    },
    update(key, patch) {
      options.store.update(key, patch);
      publish();
      return view().find((feature) => feature.key === key)!;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  service.refresh();
  return service;
}
