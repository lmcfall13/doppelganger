import type { Feature, FeatureFile, FeatureKey, FeatureView, Interaction, InteractionRoutes, RouteProblem } from '@doppelganger/extractor/schema';
import { emptyFeature, type FeatureStore } from './featureStore';

/**
 * Merges what the source says today with what is saved. Interactions that run the
 * same named function become one feature. A saved record is never dropped.
 */
export function buildFeatureView(interactions: InteractionRoutes[], file: FeatureFile): FeatureView[] {
  const groups = new Map<FeatureKey, InteractionRoutes[]>();
  for (const found of interactions) {
    const key = found.handler ?? found.key;
    groups.set(key, [...(groups.get(key) ?? []), found]);
  }
  const keys = [...new Set([...groups.keys(), ...Object.keys(file.features)])];
  return keys.sort(byText).map((key) => {
    const triggers = [...(groups.get(key) ?? [])].sort((a, b) => byText(a.key, b.key));
    const saved = { ...emptyFeature(), ...file.features[key] };
    return {
      key,
      status: triggers.length === 0 ? 'stale' : file.features[key] ? 'current' : 'new',
      handler: triggers[0]?.handler ?? null,
      triggers: triggers.map(interactionOf),
      description: saved.description,
      tests: saved.tests,
      layout: saved.layout,
      routes: [...new Set(triggers.flatMap((trigger) => trigger.routes))].sort(byText),
      unresolved: distinct(triggers.flatMap((trigger) => trigger.unresolved)),
    };
  });
}

function interactionOf(found: InteractionRoutes): Interaction {
  const { key, file, line, component, element, name, event, data } = found;
  return { key, file, line, component, element, name, event, data };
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
  store: FeatureStore;
  log?: (message: string) => void;
}): FeatureService {
  const log = options.log ?? console.log;
  const listeners = new Set<(json: string) => void>();
  let interactions: InteractionRoutes[] = [];
  let text = '';

  function view() {
    return buildFeatureView(interactions, options.store.read());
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
