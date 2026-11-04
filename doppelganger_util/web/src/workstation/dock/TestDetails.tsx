import type { TestInfo, TestResult } from '@doppelganger/extractor/schema';
import { stepActual } from '../types';

/** A test's header, laid out: what is given, what goes in, what should come out, and what came out. */
export function TestDetails({ test, result, onReplay }: { test: TestInfo; result?: TestResult; onReplay?: (step: number) => void }) {
  const spec = test.spec;
  return (
    <div className="ws-tdetail">
      {spec?.kind === 'integration' && (
        <>
          <p className="ws-tgiven">
            <span className="ws-muted">Given </span>
            {givenText(spec.given)}
          </p>
          <table className="ws-tsteps">
            <thead>
              <tr>
                <th>#</th>
                <th>Request</th>
                <th>Expected</th>
                <th>Actual</th>
              </tr>
            </thead>
            <tbody>
              {spec.steps.map((step, index) => {
                const actual = stepActual(result, index);
                return (
                  <tr key={index}>
                    <td className="ws-muted">{index + 1}</td>
                    <td>
                      {step.as && <span className="ws-muted">as {step.as} </span>}
                      <code>
                        {step.request.method} {step.request.path}
                      </code>
                      {step.request.body !== undefined && <Value value={step.request.body} />}
                    </td>
                    <td>
                      <b>{step.expect.status}</b>
                      {step.expect.body !== undefined && <Value value={step.expect.body} />}
                    </td>
                    <td>
                      {actual ? (
                        <>
                          <b className={actual.status === step.expect.status ? undefined : 'ws-bad'}>{actual.status}</b>
                          {actual.ran && Object.keys(actual.ran).length > 0 && onReplay && (
                            <button type="button" className="ws-btn ws-sm ws-replay-btn" onClick={() => onReplay(index)} title="Watch this request travel through the code that ran">
                              ▶ Replay
                            </button>
                          )}
                          <Value value={actual.body} />
                        </>
                      ) : (
                        <span className="ws-muted">{result ? 'Not reached' : 'Not run yet'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      {spec?.kind === 'unit' && (
        <dl className="ws-tunit">
          <dt>Call</dt>
          <dd>
            <code>
              {spec.call}({spec.input.map((value) => show(value)).join(', ')})
            </code>
          </dd>
          <dt>Expected</dt>
          <dd>
            <Value value={spec.expect} />
          </dd>
          <dt>Actual</dt>
          <dd>{result && 'actual' in result ? <Value value={result.actual} /> : <span className="ws-muted">Not run yet</span>}</dd>
        </dl>
      )}
      {spec?.hasCheck && <p className="ws-muted">It also checks something in code that the header can't say.</p>}
      {test.problems.map((problem) => (
        <p key={problem} className="ws-tproblem">
          {problem}
        </p>
      ))}
    </div>
  );
}

function givenText(given: { users?: string[]; todos?: Record<string, string[]> }): string {
  const parts: string[] = [];
  if (given.users?.length) parts.push(`${given.users.length === 1 ? 'user' : 'users'} ${given.users.join(', ')}`);
  for (const [user, titles] of Object.entries(given.todos ?? {})) parts.push(`${user}'s todos: ${titles.map((title) => `"${title}"`).join(', ')}`);
  return parts.length ? parts.join('; ') : 'an empty database';
}

function Value({ value }: { value: unknown }) {
  return <code className="ws-json">{show(value)}</code>;
}

/** Data as written, with any computed part shown as its code. */
function show(value: unknown): string {
  return JSON.stringify(value, (_key, item) => (item && typeof item === 'object' && '$code' in item ? `‹${String((item as { $code: unknown }).$code)}›` : item)) ?? 'undefined';
}
