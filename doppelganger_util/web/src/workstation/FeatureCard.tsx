import { useEffect, useState } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { Icon } from './icons';
import { featureFacts } from './labels';

interface Props {
  feature: FeatureView;
  onClose: () => void;
}

/** The open feature, under the phone: what it is, its key, and what it reaches. */
export function FeatureCard({ feature, onClose }: Props) {
  const facts = featureFacts(feature);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <section className="ws-feature-card" aria-label="Open feature">
      <header>
        <h3 className={facts.described ? undefined : 'ws-muted'}>{facts.title}</h3>
        <button type="button" className="ws-feature-close" onClick={onClose} aria-label="Close feature" title="Close feature">
          <Icon.close />
        </button>
      </header>
      <dl className="ws-facts">
        <dt>Key</dt>
        <dd className="ws-fact-key">
          <code title={facts.key}>{facts.key}</code>
          <button
            type="button"
            className="ws-link-btn"
            onClick={() => void navigator.clipboard?.writeText(facts.key).then(() => setCopied(true), () => undefined)}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </dd>
        <dt>Runs on</dt>
        <dd>{facts.runsOn.length ? facts.runsOn.join(', ') : 'Nothing in the app now'}</dd>
        <dt>Routes</dt>
        <dd>{facts.routes.length ? facts.routes.join(', ') : "Doesn't reach the server"}</dd>
        <dt>Tables</dt>
        <dd>{facts.tables.length ? facts.tables.join(', ') : 'None'}</dd>
        <dt>Tests</dt>
        <dd>{facts.tests ? `${facts.tests} ${facts.tests === 1 ? 'test' : 'tests'}` : 'No tests mapped yet'}</dd>
      </dl>
      {facts.notes.map((note) => (
        <p key={note} className="ws-feature-note">
          {note}
        </p>
      ))}
    </section>
  );
}
