import type { Feature, FeatureStatus } from './types';

interface Props {
  features: Feature[];
  selected: string | null;
  status: (f: Feature) => FeatureStatus;
  pathOnly: boolean;
  onSelect: (featureId: string) => void;
  onPathOnly: (on: boolean) => void;
}

export function FeatureBar({ features, selected, status, pathOnly, onSelect, onPathOnly }: Props) {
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
      <span className="ws-vsep" />
      <label className="ws-switch">
        <input type="checkbox" checked={pathOnly} onChange={e => onPathOnly(e.target.checked)} />
        Path only
      </label>
    </div>
  );
}
