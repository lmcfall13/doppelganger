import type { Graph } from '@doppelganger/extractor/schema';
import { nodeLabel } from '../feature';
import type { TestCase } from '../features.data';
import { Icon } from '../icons';
import { testPayload, type Feature, type TestResult } from '../types';

interface Props {
  graph: Graph;
  features: Feature[];
  tests: TestCase[];
  results: Record<string, TestResult>;
  failNodes: Record<string, string>;
  feature: Feature | undefined;
  busy: boolean;
  onRun: (t: TestCase) => void;
  onOpenNode: (id: string) => void;
}

export function TestsTab({ graph, features, tests, results, failNodes, feature, busy, onRun, onOpenNode }: Props) {
  if (feature && !feature.node) {
    return (
      <div className="ws-empty-state">
        <div>
          <strong>No server tests for this one</strong>
          {feature.name} only changes state on the device.
        </div>
      </div>
    );
  }
  const scope = feature ? [feature] : features.filter(f => f.node);

  return (
    <div className="ws-tests">
      {scope.map(f => {
        const ts = tests.filter(t => t.node === f.node);
        const passing = ts.filter(t => results[t.id]?.status === 'pass').length;
        return (
          <div key={f.id}>
            <div className="ws-tgroup-h">
              <span>{f.name}</span>
              <span className="ws-muted">{ts.length ? `${passing} of ${ts.length} passing` : 'No tests yet'}</span>
            </div>
            {ts.map(t => {
              const r = results[t.id] ?? { status: 'idle' };
              const failAt = failNodes[t.id];
              const payload = JSON.stringify(testPayload(t));
              return (
                <div className="ws-trow" key={t.id}>
                  <span className={`ws-tstat ws-${r.status}`}>
                    {r.status === 'pass' ? <Icon.check /> : r.status === 'fail' ? <Icon.x /> : null}
                  </span>
                  <div className="ws-tn">
                    {t.name}
                    {r.status === 'fail' ? (
                      <small className="ws-bad">
                        Expected {t.expect}, got {r.got}.{' '}
                        {failAt && (
                          <>
                            Breaks at <code onClick={() => onOpenNode(failAt)}>{nodeLabel(failAt, graph.nodes[failAt])}</code>
                          </>
                        )}
                      </small>
                    ) : (
                      <small>{f.name}</small>
                    )}
                  </div>
                  <code className="ws-tp" title={payload}>
                    {payload}
                  </code>
                  <span className="ws-te">
                    Expects <b>{t.expect}</b>
                  </span>
                  <span className="ws-tact">
                    <button className="ws-play" onClick={() => onRun(t)} disabled={busy} aria-label={`Run ${t.name}`}>
                      <Icon.play />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
