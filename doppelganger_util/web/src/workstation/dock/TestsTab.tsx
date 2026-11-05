import { useEffect, useState } from 'react';
import type { TestId, TestInfo, TestList, TestResult } from '@doppelganger/extractor/schema';
import { Icon } from '../icons';
import { groupTests, KIND_TITLES, type TestState } from '../types';
import { TestDetails } from './TestDetails';

interface Props {
  /** The tests in scope: the selected feature's, or all of them. */
  tests: TestInfo[];
  /** The whole list, for problems worth pointing out. */
  list: TestList | null;
  scoped: boolean;
  states: Record<TestId, TestState | undefined>;
  results: Record<TestId, TestResult | undefined>;
  busy: boolean;
  onRun: (id: TestId) => void;
  onReplay: (test: TestInfo, step: number) => void;
}

const STATE_CLASS: Partial<Record<TestState, string>> = { passed: 'ws-pass', failed: 'ws-fail', running: 'ws-running' };

export function TestsTab({ tests, list, scoped, states, results, busy, onRun, onReplay }: Props) {
  // A feature's few tests open showing their data; the full list starts closed.
  // Reset only when the set of tests changes, not each time the list is read again after a run.
  const [open, setOpen] = useState<Set<TestId>>(new Set());
  const ids = tests.map((test) => test.id).join(',');
  useEffect(() => setOpen(new Set(scoped && ids ? ids.split(',') : [])), [scoped, ids]);
  const toggle = (id: TestId) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!list) {
    return (
      <div className="ws-empty-state">
        <div>
          <strong>Reading the app's tests</strong>
        </div>
      </div>
    );
  }
  if (tests.length === 0) {
    return (
      <div className="ws-empty-state">
        <div>
          {scoped ? (
            <strong>No tests check this feature yet.</strong>
          ) : (
            <>
              <strong>The app has no numbered tests</strong>
              A test joins in when it is written with integrationTest or unitTest and numbered, like T001.
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ws-tests">
      {list.duplicates.length > 0 && <p className="ws-test-warning">Numbers used twice: {list.duplicates.join(', ')}</p>}
      {list.unnumbered.length > 0 && <p className="ws-test-warning">{list.unnumbered.length} tests have no number yet.</p>}
      {list.unstructured.length > 0 && (
        <p className="ws-test-warning">
          {list.unstructured.join(', ')} {list.unstructured.length === 1 ? 'has' : 'have'} no header: write {list.unstructured.length === 1 ? 'it' : 'them'} with integrationTest or unitTest.
        </p>
      )}
      {groupTests(tests).map((group) => (
        <section key={group.kind}>
          <div className="ws-tgroup-h">
            <span>{KIND_TITLES[group.kind]}</span>
            <span className="ws-muted">{group.tests.length}</span>
          </div>
          {group.tests.map((test) => {
            const state = states[test.id];
            const failure = results[test.id]?.failure;
            const expanded = open.has(test.id);
            return (
              <div key={test.id} className={`ws-tblock${expanded ? ' ws-open' : ''}`}>
                <div className="ws-trow">
                  <span className={`ws-tstat ${(state && STATE_CLASS[state]) ?? ''}`}>
                    {state === 'passed' ? <Icon.check /> : state === 'failed' ? <Icon.x /> : null}
                  </span>
                  <button type="button" className="ws-tn ws-tn-toggle" aria-expanded={expanded} onClick={() => toggle(test.id)}>
                    <span className="ws-tchev" aria-hidden="true">
                      {expanded ? '▾' : '▸'}
                    </span>
                    {test.name}
                    {failure ? <small className="ws-bad">{failure.split('\n')[0]}</small> : <small>{state === 'skipped' ? 'Did not run' : test.package}</small>}
                  </button>
                  <code className="ws-tp" title={`${test.file}:${test.line}`}>
                    {test.file}:{test.line}
                  </code>
                  <span className="ws-te">{test.id}</span>
                  <span className="ws-tact">
                    <button className="ws-play" onClick={() => onRun(test.id)} disabled={busy} aria-label={`Run ${test.id}`}>
                      <Icon.play />
                    </button>
                  </span>
                </div>
                {expanded && <TestDetails test={test} result={results[test.id]} onReplay={(step) => onReplay(test, step)} />}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
