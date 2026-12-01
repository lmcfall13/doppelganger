import type { FeatureExplanation, FeatureKey, FeatureView, GlossaryTerm, AppGraph } from '@doppelganger/extractor/schema';
import { routeOf } from '@doppelganger/extractor/queries';
import { featureLabel, fileRef, nodeLabel } from './labels';
import { folderOf, roleFamily } from '../collapse';
import { Icon } from './icons';

interface Props {
  graph: AppGraph;
  nodeId: string;
  features: FeatureView[];
  subgraphs: Map<FeatureKey, Set<string>>;
  onClose: () => void;
  onOpenNode: (id: string) => void;
  onOpenFeature: (key: FeatureKey) => void;
  /** The open feature's explanation, to show how this function is explained in it. */
  explanation?: FeatureExplanation;
  glossary?: GlossaryTerm[];
}

const into = (map: Record<string, string[]>, id: string) => Object.keys(map).filter(from => map[from].includes(id));

export function Inspector({
  graph,
  nodeId,
  features,
  subgraphs,
  onClose,
  onOpenNode,
  onOpenFeature,
  explanation,
  glossary = [],
}: Props) {
  const n = graph.nodes[nodeId];
  if (!n) return null;

  const name = nodeLabel(nodeId, n, routeOf(graph, nodeId));
  const known = (ids: string[]) => ids.filter(id => graph.nodes[id]);
  const calls = known(graph.calls[nodeId] ?? []);
  const calledBy = known(into(graph.calls, nodeId));
  const handsTo = known(graph.next[nodeId] ?? []);
  const handedFrom = known(into(graph.next, nodeId));
  const usedBy = features.filter(f => subgraphs.get(f.key)?.has(nodeId));
  const note = explanation?.annotations.find(a => a.node === nodeId);
  const term = (id: string) => glossary.find(t => t.id === id)?.name ?? id;
  const titled = (id: string, titles: Record<string, string>) => (titles[id] ? `${titles[id]} (${term(id)})` : term(id));

  const links = (ids: string[]) =>
    ids.length ? (
      <div className="ws-nlinks">
        {ids.map(id => (
          <button key={id} className="ws-nlink" onClick={() => onOpenNode(id)}>
            {nodeLabel(id, graph.nodes[id], routeOf(graph, id))}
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

      {note && explanation && (
        <div className="ws-ins-sec ws-ins-explain">
          <h4>In this feature</h4>
          <dl className="ws-kv">
            <dt>Stage</dt>
            <dd>{titled(note.stage, explanation.stageTitles)}</dd>
            <dt>Part</dt>
            <dd>{titled(note.part, explanation.partTitles)}</dd>
            <dt>Key</dt>
            <dd>{note.key ? '★ Crucial in this feature' : <span className="ws-muted">No</span>}</dd>
            {note.note && (
              <>
                <dt>Note</dt>
                <dd>{note.note}</dd>
              </>
            )}
          </dl>
          {note.status === 'check' && <p className="ws-check-note">The code changed after this was explained.</p>}
          {note.status === 'stale' && <p className="ws-muted">This function is no longer in the feature.</p>}
        </div>
      )}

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
              <button key={f.key} className="ws-fchip" onClick={() => onOpenFeature(f.key)}>
                {featureLabel(f)}
              </button>
            ))}
          </div>
        ) : (
          <span className="ws-muted">No feature reaches this yet</span>
        )}
      </div>

    </aside>
  );
}
