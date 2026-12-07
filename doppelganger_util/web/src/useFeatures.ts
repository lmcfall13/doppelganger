import type { Explanations, FeatureView } from '@doppelganger/extractor/schema';
import { useEffect, useState } from 'react';
import { onEvent } from './events';
import { parseOrNull } from './json';

// The server sends every feature on connect and again after every change.
export function useFeatures(): FeatureView[] {
  const [features, setFeatures] = useState<FeatureView[]>([]);
  useEffect(
    () =>
      onEvent('features', (data) => {
        const next = parseOrNull<typeof features>(data);
        if (next) setFeatures(next);
      }),
    [],
  );
  return features;
}

const EMPTY: Explanations = { glossary: [], features: {}, scopes: {} };

// The glossary, every feature's explanation and the agent's scopes, sent whole on connect and after every change.
export function useExplanations(): Explanations {
  const [explanations, setExplanations] = useState<Explanations>(EMPTY);
  useEffect(
    () =>
      onEvent('explanations', (data) => {
        const next = parseOrNull<typeof explanations>(data);
        if (next) setExplanations(next);
      }),
    [],
  );
  return explanations;
}
