import { routeOf } from '@doppelganger/extractor/queries';
import type { AppGraph } from '@doppelganger/extractor/schema';
import { roleFamily } from './collapse';
import { processLabel } from './labels';

export function DetailPanel(props: { graph: AppGraph; id: string; onSelect(id: string): void; onClose(): void }) {
  const { graph, id, onSelect } = props;
  const node = graph.nodes[id];
  const out = (kind: 'calls' | 'next') => graph[kind][id] ?? [];
  const into = (kind: 'calls' | 'next') =>
    Object.entries(graph[kind])
      .filter(([, targets]) => targets.includes(id))
      .map(([from]) => from)
      .sort();
  const unresolved = graph.unresolved[id] ?? [];

  const list = (title: string, ids: string[]) =>
    ids.length === 0 ? null : (
      <section className="detail-section">
        <h3>{title}</h3>
        <ul>
          {ids.map((other) => (
            <li key={other}>
              <button
                type="button"
                className={`link role-text-${roleFamily(graph.nodes[other].role)}`}
                onClick={() => onSelect(other)}
                title={other}
              >
                {processLabel(other, graph.nodes[other], routeOf(graph, other))}
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <aside className="detail" aria-label="Process details">
      <header className="detail-header">
        <h2>{processLabel(id, node, routeOf(graph, id))}</h2>
        <button type="button" className="close" onClick={props.onClose} aria-label="Close details">
          ×
        </button>
      </header>
      <dl className="facts">
        <dt>Role</dt>
        <dd>
          <span className={`swatch role-${roleFamily(node.role)}`} /> {node.role}
        </dd>
        <dt>Phase</dt>
        <dd>{node.phase}</dd>
        {routeOf(graph, id) ? (
          <>
            <dt>Entry</dt>
            <dd>
              <code>{routeOf(graph, id)}</code>
            </dd>
          </>
        ) : null}
        <dt>Owner</dt>
        <dd>{node.owner ?? 'none'}</dd>
        <dt>Written in</dt>
        <dd>
          <code>
            {node.file}:{node.lines[0]}–{node.lines[1]}
          </code>
        </dd>
      </dl>
      {list('Calls', out('calls'))}
      {list('Called by', into('calls'))}
      {list('Hands the request to', out('next'))}
      {list('Gets the request from', into('next'))}
      {unresolved.length > 0 ? (
        <section className="detail-section">
          <h3>Could not follow</h3>
          <ul>
            {unresolved.map((u) => (
              <li key={`${u.line}:${u.code}`} className="unresolved">
                <code>{u.code}</code> on line {u.line}: {u.why}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="node-id">
        <code>{id}</code>
      </p>
    </aside>
  );
}
