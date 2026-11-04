import type { ReactNode } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { Icon } from '../icons';
import type { DockTab } from '../types';

interface Props {
  tab: DockTab;
  onTab: (tab: DockTab) => void;
  feature: FeatureView | undefined;
  testCount: { label: string; bad: boolean } | null;
  busy: boolean;
  canRun: boolean;
  onRunAll: () => void;
  /** Omitted when the panel is the only pane open. */
  onClose?: () => void;
  children: ReactNode;
}

const TABS: { id: DockTab; label: string }[] = [
  { id: 'tests', label: 'Tests' },
  { id: 'database', label: 'Database' },
];

export function Dock({ tab, onTab, feature, testCount, busy, canRun, onRunAll, onClose, children }: Props) {
  return (
    <section className="ws-dock ws-card">
      <div className="ws-dock-head">
        <div className="ws-seg" role="tablist">
          {TABS.map((item) => {
            const count = item.id === 'tests' ? testCount : null;
            return (
              <button key={item.id} role="tab" aria-selected={tab === item.id} onClick={() => onTab(item.id)}>
                {item.label}
                {count && <span className={`ws-count${count.bad ? ' ws-bad' : ''}`}>{count.label}</span>}
              </button>
            );
          })}
        </div>
        <div className="ws-dock-ctx">
          {feature ? (
            <b className={feature.description ? undefined : 'ws-muted'}>{feature.description || 'No description yet'}</b>
          ) : (
            <span className="ws-desc">{tab === 'tests' ? 'All tests' : 'All tables'}</span>
          )}
          {tab === 'tests' && canRun && (
            <button className="ws-btn ws-sm ws-primary" onClick={onRunAll} disabled={busy}>
              <Icon.play /> Run {feature ? 'these' : 'all'} tests
            </button>
          )}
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
