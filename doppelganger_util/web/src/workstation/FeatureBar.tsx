import type { Feature, FeatureStatus } from './types';

interface Props {
  features: Feature[];
  selected: string | null;
  status: (f: Feature) => FeatureStatus;
  onSelect: (featureId: string) => void;
}

export function FeatureBar({ features, selected, status, onSelect }: Props) {
  return (
    <div className="ws-featbar ws-glass">
      <span className="ws-lead">Features</span>
      {features.map(f => {
        const st = status(f);
        return (
          <button key={f.id} className="ws-chip" aria-pressed={selected === f.id} onClick={() => onSelect(f.id)}>
            <span className={`ws-dot${st ? ` ws-${st}` : ''}`} />
            {f.name}
          </button>
        );
      })}
    </div>
  );
}
