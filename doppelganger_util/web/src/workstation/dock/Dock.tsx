import type { ReactNode } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { Icon } from '../icons';
import { plainEvent } from '../inspect';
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

/** What runs the feature, such as "Log in · press, Username · submit with Enter". */
function triggerLine(feature: FeatureView): string {
  return feature.triggers.map((trigger) => `${trigger.name} · ${plainEvent(trigger.event)}`).join(', ');
}

/** Why a selected feature lights up nothing on the graph, if it doesn't. */
function featureNote(feature: FeatureView): string {
  if (feature.status === 'stale') return "This interaction is no longer in the app's code.";
  if (feature.unresolved.length) return `${feature.unresolved.length} request${feature.unresolved.length === 1 ? '' : 's'} could not be read: ${feature.unresolved[0].why}`;
  return feature.routes.length ? '' : "This feature doesn't reach the server.";
}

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
            <div className="ws-dock-feature">
              <b className={feature.description ? undefined : 'ws-muted'}>{feature.description || 'No description yet'}</b>
              {feature.triggers.length > 0 && <span className="ws-desc">{triggerLine(feature)}</span>}
              <span className="ws-desc">{featureNote(feature) || feature.routes.join(', ')}</span>
            </div>
          ) : (
            <span className="ws-desc">All features</span>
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
