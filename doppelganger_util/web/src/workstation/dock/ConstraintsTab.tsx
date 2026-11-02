import { useEffect, useState } from 'react';
import type { Graph } from '@doppelganger/extractor/schema';
import { nodeLabel } from '../feature';
import type { Constraint, TestCase } from '../features.data';
import { Icon } from '../icons';
import { featureOrder } from '../trace';
import { constraintStatus, type Feature, type TestResult } from '../types';

interface Props {
  graph: Graph;
  features: Feature[];
  featureSets: Map<string, Set<string>>;
  constraints: Constraint[];
  tests: TestCase[];
  results: Record<string, TestResult>;
  feature: Feature | undefined;
  onAdd: (nodeId: string, text: string) => void;
  onOpenNode: (id: string) => void;
}

const WORD = { pass: 'Holding', fail: 'Broken', idle: 'Not run', none: 'No test yet' } as const;

export function ConstraintsTab({ graph, features, featureSets, constraints, tests, results, feature, onAdd, onOpenNode }: Props) {
  const pathNodes = feature?.node ? featureOrder(graph, feature.node) : [];
  const handlerAt = pathNodes.indexOf(feature?.node ?? '');
  const defaultNode = pathNodes[handlerAt + 1] ?? pathNodes[0] ?? '';
  const [text, setText] = useState('');
  const [node, setNode] = useState(defaultNode);

  useEffect(() => setNode(defaultNode), [defaultNode]);

  if (feature && !feature.node) {
    return (
      <div className="ws-empty-state">
        <div>
          <strong>Nothing to constrain on the server</strong>
          This feature never leaves the device.
        </div>
      </div>
    );
  }

  const scope = feature ? [feature] : features.filter(f => f.node);
  const seen = new Set<string>();
  const add = () => {
    if (!text.trim() || !node) return;
    onAdd(node, text.trim());
    setText('');
  };

  return (
    <>
      <div className="ws-cons">
        {scope.map(f => {
          const inFeature = featureSets.get(f.id);
          const cs = constraints.filter(c => inFeature?.has(c.node) && (feature || !seen.has(c.id)));
          cs.forEach(c => seen.add(c.id));
          if (!cs.length) return null;
          return (
            <div key={f.id}>
              <div className="ws-tgroup-h">
                <span>{f.name}</span>
                <span className="ws-muted">
                  {cs.length} {cs.length === 1 ? 'rule' : 'rules'}
                </span>
              </div>
              {cs.map(c => {
                const st = constraintStatus(c, results);
                const t = c.test ? tests.find(x => x.id === c.test) : undefined;
                return (
                  <div className="ws-crow" key={c.id}>
                    <span className={`ws-cshield ws-${st}`}>
                      <Icon.shield />
                    </span>
                    <div className="ws-ct">
                      <div>{c.text}</div>
                      <div className="ws-cm">
                        On <code onClick={() => onOpenNode(c.node)}>{nodeLabel(c.node, graph.nodes[c.node])}</code>,{' '}
                        {c.by === 'you' ? 'added by you' : 'suggested by the agent'}
                      </div>
                    </div>
                    <div className="ws-cl">
                      {t && <span className="ws-muted">{t.name}</span>}
                      <span className={`ws-pill ws-${st}`}>{WORD[st]}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {feature && (
        <div className="ws-cadd">
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && add()}
            placeholder="Add a rule, like “Titles stay under 140 characters”"
            aria-label="New constraint"
          />
          <select value={node} onChange={e => setNode(e.target.value)} aria-label="Function">
            {pathNodes.map(id => (
              <option key={id} value={id}>
                {nodeLabel(id, graph.nodes[id])}
              </option>
            ))}
          </select>
          <button className="ws-btn ws-primary" onClick={add} disabled={!text.trim()}>
            Add constraint
          </button>
        </div>
      )}
    </>
  );
}
