import type { ReactNode } from 'react';
import { Icon } from '../icons';
import type { DockTab, Feature } from '../types';

interface Props {
  tab: DockTab;
  onTab: (t: DockTab) => void;
  feature: Feature | undefined;
  testCount: { label: string; bad: boolean } | null;
  consCount: { label: string; bad: boolean } | null;
  isTestTrace: boolean;
  busy: boolean;
  onRunAll: () => void;
  /** Omitted when the panel is the only pane open. */
  onClose?: () => void;
  children: ReactNode;
}

const TABS: { id: DockTab; label: string }[] = [
  { id: 'trace', label: 'Trace' },
  { id: 'tests', label: 'Tests' },
  { id: 'constraints', label: 'Constraints' },
];

export function Dock({ tab, onTab, feature, testCount, consCount, isTestTrace, busy, onRunAll, onClose, children }: Props) {
  return (
    <section className="ws-dock ws-card">
      <div className="ws-dock-head">
        <div className="ws-seg" role="tablist">
          {TABS.map(t => {
            const count = t.id === 'tests' ? testCount : t.id === 'constraints' ? consCount : null;
            return (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => onTab(t.id)}>
                {t.label}
                {count && <span className={`ws-count${count.bad ? ' ws-bad' : ''}`}>{count.label}</span>}
              </button>
            );
          })}
        </div>
        <div className="ws-dock-ctx">
          {feature ? (
            <>
              <b>{feature.name}</b>
              <span className="ws-desc">{feature.description}</span>
            </>
          ) : (
            <span className="ws-desc">All features</span>
          )}
          {tab === 'tests' && feature?.node !== null && (
            <button className="ws-btn ws-sm ws-primary" onClick={onRunAll} disabled={busy}>
              <Icon.play /> Run {feature ? 'these' : 'all'} tests
            </button>
          )}
          {tab === 'trace' && isTestTrace && <span className="ws-pill">Test run</span>}
        </div>
        {onClose && (
          <button type="button" className="ws-dock-close" onClick={onClose} aria-label="Close panel" title="Close panel">
            <Icon.x />
          </button>
        )}
      </div>
      <div className="ws-dock-body">{children}</div>
    </section>
  );
}
