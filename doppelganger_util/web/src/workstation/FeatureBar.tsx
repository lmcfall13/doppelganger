import type { FeatureKey, FeatureView } from '@doppelganger/extractor/schema';
import { featureLabel } from './labels';
import type { FeatureStatus } from './types';

interface Props {
  features: FeatureView[];
  selected: FeatureKey | null;
  status: (feature: FeatureView) => FeatureStatus;
  onSelect: (key: FeatureKey) => void;
}

export function FeatureBar({ features, selected, status, onSelect }: Props) {
  return (
    <div className="ws-featbar ws-glass">
      <span className="ws-lead">Features</span>
      {features.map((feature) => {
        const dot = status(feature);
        const stale = feature.status === 'stale';
        return (
          <button
            key={feature.key}
            className={`ws-chip${stale ? ' ws-stale' : ''}`}
            aria-pressed={selected === feature.key}
            title={stale ? `This interaction is no longer in the app's code: ${feature.key}` : feature.key}
            onClick={() => onSelect(feature.key)}
          >
            <span className={`ws-dot${dot ? ` ws-${dot}` : ''}`} />
            {featureLabel(feature)}
          </button>
        );
      })}
    </div>
  );
}
