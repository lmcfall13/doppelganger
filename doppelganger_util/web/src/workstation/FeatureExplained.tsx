import type { FeatureExplanation } from '@doppelganger/extractor/schema';

interface Props {
  explanation: FeatureExplanation | undefined;
  /** How many functions are in the feature's subgraph. */
  functions: number;
  /** The selection lit up now, if any. */
  activeSelection: string | null;
  onSelection: (id: string) => void;
}

/** On the feature card: how much of the feature is explained, and its named outcomes. */
export function FeatureExplained({ explanation, functions, activeSelection, onSelection }: Props) {
  if (functions === 0 && !explanation) return null;
  const annotations = explanation?.annotations ?? [];
  const explained = annotations.filter((a) => a.status !== 'stale').length;
  const check = annotations.filter((a) => a.status === 'check').length;
  const stale = annotations.filter((a) => a.status === 'stale').length;
  const selections = explanation?.selections ?? [];
  return (
    <div className="ws-explained">
      <dl className="ws-facts">
        <dt>Explained</dt>
        <dd>
          {functions === 0 ? 'Nothing to explain on the server' : explained === 0 ? 'Not explained yet' : `${Math.min(explained, functions)} of ${functions} functions`}
          {check > 0 && <span className="ws-check-note"> · {check} to check</span>}
        </dd>
        {selections.length > 0 && (
          <>
            <dt>Outcomes</dt>
            <dd className="ws-selections">
              {selections.map((selection) => (
                <button
                  key={selection.id}
                  type="button"
                  className={`ws-fchip${activeSelection === selection.id ? ' ws-active' : ''}${selection.status === 'check' ? ' ws-check' : ''}`}
                  title={selection.status === 'check' ? `${selection.text || selection.name}. One of its functions is gone.` : selection.text || undefined}
                  aria-pressed={activeSelection === selection.id}
                  onClick={() => onSelection(selection.id)}
                >
                  {selection.name}
                </button>
              ))}
            </dd>
          </>
        )}
      </dl>
      {stale > 0 && (
        <p className="ws-feature-note">
          {stale} explanation{stale === 1 ? ' points' : 's point'} at functions no longer in this feature.
        </p>
      )}
    </div>
  );
}
