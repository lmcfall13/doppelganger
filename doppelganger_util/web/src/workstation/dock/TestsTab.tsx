import type { TestId, TestInfo, TestList, TestResult } from '@doppelganger/extractor/schema';
import { Icon } from '../icons';
import type { TestState } from '../types';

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
}

const STATE_CLASS: Partial<Record<TestState, string>> = { passed: 'ws-pass', failed: 'ws-fail', running: 'ws-running' };

export function TestsTab({ tests, list, scoped, states, results, busy, onRun }: Props) {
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
          <strong>{scoped ? 'No tests for this feature yet' : 'The app has no numbered tests'}</strong>
          {scoped ? 'Tests are mapped to a feature by number.' : 'A test joins in when its name starts with a number, like T001.'}
        </div>
      </div>
    );
  }

  return (
    <div className="ws-tests">
      {list.duplicates.length > 0 && <p className="ws-test-warning">Numbers used twice: {list.duplicates.join(', ')}</p>}
      {list.unnumbered.length > 0 && <p className="ws-test-warning">{list.unnumbered.length} tests have no number yet.</p>}
      {tests.map((test) => {
        const state = states[test.id];
        const failure = results[test.id]?.failure;
        return (
          <div className="ws-trow" key={test.id}>
            <span className={`ws-tstat ${(state && STATE_CLASS[state]) ?? ''}`}>
              {state === 'passed' ? <Icon.check /> : state === 'failed' ? <Icon.x /> : null}
            </span>
            <div className="ws-tn">
              {test.name}
              {failure ? <small className="ws-bad">{failure.split('\n')[0]}</small> : <small>{state === 'skipped' ? 'Did not run' : test.package}</small>}
            </div>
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
        );
      })}
    </div>
  );
}
