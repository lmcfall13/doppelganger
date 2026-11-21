import type { Explanations, FeatureView } from '@doppelganger/extractor/schema';
import { useEffect, useState } from 'react';
import { onEvent } from './events';

// The server sends every feature on connect and again after every change.
export function useFeatures(): FeatureView[] {
  const [features, setFeatures] = useState<FeatureView[]>([]);
  useEffect(() => onEvent('features', (data) => setFeatures(JSON.parse(data))), []);
  return features;
}

const EMPTY: Explanations = { glossary: [], features: {}, scopes: {} };

// The glossary, every feature's explanation and the agent's scopes, sent whole on connect and after every change.
export function useExplanations(): Explanations {
  const [explanations, setExplanations] = useState<Explanations>(EMPTY);
  useEffect(() => onEvent('explanations', (data) => setExplanations(JSON.parse(data))), []);
  return explanations;
}
