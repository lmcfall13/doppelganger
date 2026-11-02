import { useState } from 'react';
import type { Graph } from '@doppelganger/extractor/schema';
import { fileRef, nodeLabel } from './labels';
import { folderOf, roleFamily } from '../collapse';
import type { Constraint, TestCase } from './features.data';
import { Icon } from './icons';
import { constraintStatus, type Feature, type TestResult } from './types';

interface Props {
  graph: Graph;
  nodeId: string;
  features: Feature[];
  featureSets: Map<string, Set<string>>;
  constraints: Constraint[];
  tests: TestCase[];
  results: Record<string, TestResult>;
  onClose: () => void;
  onOpenNode: (id: string) => void;
  onOpenFeature: (featureId: string) => void;
  onAddConstraint: (nodeId: string, text: string) => void;
}

const into = (map: Record<string, string[]>, id: string) => Object.keys(map).filter(from => map[from].includes(id));

export function Inspector({
  graph,
  nodeId,
  features,
  featureSets,
  constraints,
  tests,
  results,
  onClose,
  onOpenNode,
  onOpenFeature,
  onAddConstraint,
}: Props) {
  const [draft, setDraft] = useState('');
  const n = graph.nodes[nodeId];
  if (!n) return null;

  const name = nodeLabel(nodeId, n);
  const known = (ids: string[]) => ids.filter(id => graph.nodes[id]);
  const calls = known(graph.calls[nodeId] ?? []);
  const calledBy = known(into(graph.calls, nodeId));
  const handsTo = known(graph.next[nodeId] ?? []);
  const handedFrom = known(into(graph.next, nodeId));
  const usedBy = features.filter(f => featureSets.get(f.id)?.has(nodeId));
  const pinned = constraints.filter(c => c.node === nodeId);

  const add = () => {
    if (!draft.trim()) return;
    onAddConstraint(nodeId, draft.trim());
    setDraft('');
  };

  const links = (ids: string[]) =>
    ids.length ? (
      <div className="ws-nlinks">
        {ids.map(id => (
          <button key={id} className="ws-nlink" onClick={() => onOpenNode(id)}>
            {nodeLabel(id, graph.nodes[id])}
          </button>
        ))}
      </div>
    ) : (
      <span className="ws-muted">None</span>
    );

  return (
    <aside className="ws-inspector" aria-label={`${name} details`}>
      <div className="ws-ins-head" style={{ ['--ws-role' as string]: `var(--ws-r-${roleFamily(n.role)})` }}>
        <div className="ws-ins-title">
          <div className="ws-ins-name">{name}</div>
          <div className="ws-role">
            <i />
            {n.role}
          </div>
        </div>
        <button className="ws-ins-close" onClick={onClose} aria-label="Close">
          <Icon.close />
        </button>
      </div>

      <div className="ws-ins-sec">
        <dl className="ws-kv">
          <dt>Role</dt>
          <dd>{n.role}</dd>
          <dt>Owner</dt>
          <dd>{n.owner ? <code>{n.owner}</code> : <span className="ws-muted">None</span>}</dd>
          <dt>Folder</dt>
          <dd>
            <code>{folderOf(n)}</code>
          </dd>
          <dt>Written in</dt>
          <dd>
            <code>{fileRef(n)}</code>
          </dd>
        </dl>
      </div>

      <div className="ws-ins-sec">
        <h4>Calls</h4>
        {links(calls)}
      </div>
      <div className="ws-ins-sec">
        <h4>Called by</h4>
        {links(calledBy)}
      </div>
      {(handsTo.length > 0 || handedFrom.length > 0) && (
        <div className="ws-ins-sec">
          <h4>{handsTo.length ? 'Hands the request to' : 'Handed the request by'}</h4>
          {links(handsTo.length ? handsTo : handedFrom)}
        </div>
      )}
      <div className="ws-ins-sec">
        <h4>Used by features</h4>
        {usedBy.length ? (
          <div className="ws-nlinks">
            {usedBy.map(f => (
              <button key={f.id} className="ws-fchip" onClick={() => onOpenFeature(f.id)}>
                {f.name}
              </button>
            ))}
          </div>
        ) : (
          <span className="ws-muted">No feature reaches this yet</span>
        )}
      </div>

      <div className="ws-ins-sec">
        <h4>Constraints</h4>
        <div className="ws-ins-cons">
          {pinned.length ? (
            pinned.map(c => {
              const t = c.test ? tests.find(x => x.id === c.test) : undefined;
              return (
                <div className="ws-ic" key={c.id}>
                  <span className={`ws-cshield ws-${constraintStatus(c, results)}`}>
                    <Icon.shield />
                  </span>
                  <div>
                    <div>{c.text}</div>
                    <div className="ws-cm">
                      {c.by === 'you' ? 'Added by you' : 'Suggested by the agent'}
                      {t ? `, checked by “${t.name}”` : ', no test yet'}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <span className="ws-muted">Nothing pinned here yet.</span>
          )}
        </div>
        <div className="ws-mini-add">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && add()}
            placeholder="Pin a rule to this function"
            aria-label="New constraint"
          />
          <button className="ws-btn ws-sm ws-primary" onClick={add} disabled={!draft.trim()}>
            Add
          </button>
        </div>
      </div>
    </aside>
  );
}
