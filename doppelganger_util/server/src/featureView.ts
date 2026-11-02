import type { Feature, FeatureFile, FeatureKey, FeatureView, InteractionRoutes } from '@doppelganger/extractor/schema';
import { emptyFeature, type FeatureStore } from './featureStore';

/** Merges what the source says today with what is saved. A saved record is never dropped. */
export function buildFeatureView(interactions: InteractionRoutes[], file: FeatureFile): FeatureView[] {
  const parsed = new Map(interactions.map((interaction) => [interaction.key, interaction]));
  const keys = [...new Set([...parsed.keys(), ...Object.keys(file.features)])];
  return keys
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((key) => {
      const found = parsed.get(key);
      const saved = { ...emptyFeature(), ...file.features[key] };
      const interaction = found ? { key: found.key, file: found.file, line: found.line, component: found.component, element: found.element, name: found.name, event: found.event, data: found.data } : null;
      return {
        key,
        status: !found ? 'stale' : file.features[key] ? 'current' : 'new',
        interaction,
        description: saved.description,
        tests: saved.tests,
        layout: saved.layout,
        routes: found?.routes ?? [],
        unresolved: found?.unresolved ?? [],
      };
    });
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
