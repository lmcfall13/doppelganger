import type { Explanations, FeatureKey, GlossaryTerm } from '@doppelganger/extractor/schema';

interface Props {
  explanations: Explanations;
  /** The open feature: its terms are marked. */
  feature?: FeatureKey;
}

/**
 * The project glossary: each stage, then the parts allowed under it, with plain
 * explanations and how many functions use each. Unused terms are flagged. The agent
 * builds it; this is not the vault's Glossary.md.
 */
export function GlossaryTab({ explanations, feature }: Props) {
  const { glossary } = explanations;
  if (glossary.length === 0) {
    return <p className="ws-empty">No glossary yet. The agent builds it when it explains a feature.</p>;
  }

  const use = new Map<string, { functions: number; features: Set<FeatureKey> }>();
  const inFeature = new Set<string>();
  for (const [key, explanation] of Object.entries(explanations.features)) {
    for (const annotation of explanation.annotations) {
      if (annotation.status === 'stale') continue;
      for (const term of [annotation.stage, annotation.part]) {
        const entry = use.get(term) ?? { functions: 0, features: new Set() };
        entry.functions += 1;
        entry.features.add(key);
        use.set(term, entry);
        if (key === feature) inFeature.add(term);
      }
    }
  }

  const stages = glossary.filter((term) => term.stages.length === 0);
  const usage = (term: GlossaryTerm) => {
    const entry = use.get(term.id);
    if (!entry) return <span className="ws-unused">Unused</span>;
    return (
      <span className="ws-muted">
        {entry.functions} function{entry.functions === 1 ? '' : 's'} in {entry.features.size} feature{entry.features.size === 1 ? '' : 's'}
      </span>
    );
  };

  return (
    <div className="ws-glossary">
      {stages.map((stage) => (
        <section key={stage.id} className={`ws-gl-stage${inFeature.has(stage.id) ? ' ws-in-feature' : ''}`}>
          <header>
            <h4>{stage.name}</h4>
            <code className="ws-muted">{stage.id}</code>
            {usage(stage)}
          </header>
          {stage.explanation && <p>{stage.explanation}</p>}
          <ul>
            {glossary
              .filter((part) => part.stages.includes(stage.id))
              .map((part) => (
                <li key={part.id} className={inFeature.has(part.id) ? 'ws-in-feature' : undefined}>
                  <b>{part.name}</b> <code className="ws-muted">{part.id}</code> {usage(part)}
                  {part.explanation && <div>{part.explanation}</div>}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
