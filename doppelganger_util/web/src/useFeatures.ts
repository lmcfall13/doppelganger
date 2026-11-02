import type { FeatureView } from '@doppelganger/extractor/schema';
import { useEffect, useState } from 'react';

// The server sends every feature on connect and again after every change.
// EventSource reconnects by itself.
export function useFeatures(): FeatureView[] {
  const [features, setFeatures] = useState<FeatureView[]>([]);

  useEffect(() => {
    const source = new EventSource('/events');
    source.addEventListener('features', (event) => {
      setFeatures(JSON.parse((event as MessageEvent<string>).data));
    });
    return () => source.close();
  }, []);

  return features;
}
