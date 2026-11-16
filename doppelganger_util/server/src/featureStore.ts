import type { Feature, FeatureFile, FeatureKey } from '@doppelganger/extractor/schema';

// What the feature view reads saved features through. The database version is in
// store/features.ts. features.json is now only the seed an empty database is filled from.
export interface FeatureStore {
  read(): FeatureFile;
  /** Merges `patch` into a record, creating the record if it is missing. */
  update(key: FeatureKey, patch: Partial<Feature>): Feature;
}

export function emptyFeature(): Feature {
  return { description: '', tests: [], layout: {} };
}
