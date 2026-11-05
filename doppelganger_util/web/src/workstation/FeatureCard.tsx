import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { Icon } from './icons';
import { featureFacts } from './labels';

interface Props {
  feature: FeatureView;
  onClose: () => void;
  /** Saves a new description. Resolves true once it is saved. */
  onSaveDescription: (text: string) => Promise<boolean>;
}

/** The open feature, under the phone: what it is, its key, and what it reaches. */
export function FeatureCard({ feature, onClose, onSaveDescription }: Props) {
  const facts = featureFacts(feature);
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  // Opening another feature drops an unsaved edit.
  useEffect(() => setDraft(null), [feature.key]);
  useEffect(() => {
    if (draft !== null) editorRef.current?.focus();
  }, [draft !== null]);

  const save = async () => {
    if (draft === null || saving) return;
    setSaving(true);
    const saved = await onSaveDescription(draft.trim());
    setSaving(false);
    if (saved) setDraft(null);
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Escape and Enter belong to the editor here, not to the page.
    if (event.key === 'Escape') {
      event.stopPropagation();
      setDraft(null);
    } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void save();
    }
  };

  return (
    <section className="ws-feature-card" aria-label="Open feature">
      <header>
        {draft === null ? (
          <>
            <h3 className={facts.described ? undefined : 'ws-muted'}>{facts.title}</h3>
            <button type="button" className="ws-link-btn" onClick={() => setDraft(feature.description)}>
              {facts.described ? 'Edit' : 'Describe'}
            </button>
          </>
        ) : (
          <div className="ws-description-editor">
            <textarea
              ref={editorRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKey}
              rows={2}
              placeholder="What this feature does, in plain words"
              aria-label="Feature description"
            />
            <div className="ws-description-actions">
              <button type="button" className="ws-btn ws-sm ws-primary" onClick={() => void save()} disabled={saving}>
                {saving ? 'Saving' : 'Save'}
              </button>
              <button type="button" className="ws-btn ws-sm" onClick={() => setDraft(null)} disabled={saving}>
                Cancel
              </button>
            </div>
          </div>
        )}
        <button type="button" className="ws-feature-close" onClick={onClose} aria-label="Close feature" title="Close feature">
          <Icon.close />
        </button>
      </header>
      <dl className="ws-facts">
        <dt>Tests</dt>
        <dd>{facts.tests ? `${facts.tests} ${facts.tests === 1 ? 'test' : 'tests'}` : 'No tests mapped yet'}</dd>
      </dl>
      <details className="ws-feature-details">
        <summary>Details</summary>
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
        </dl>
      </details>
      {facts.notes.map((note) => (
        <p key={note} className="ws-feature-note">
          {note}
        </p>
      ))}
    </section>
  );
}
