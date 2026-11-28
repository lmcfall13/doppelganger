import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImportPage, type PageProps } from '../src/ImportView';
import type { AdaptationView } from '../src/importFlow';

// What the Import page shows, drawn from a state, and which buttons are there to press. No browser:
// the page is drawn to markup and read.

const clean = { ok: true, changed: [], unlogged: [], loggedButUnchanged: [], outsideTests: [] };
const counts = { at: 't', total: 43, passed: 43, failed: 0, skipped: 0 };
const view = (over: Partial<AdaptationView> = {}): AdaptationView => ({ plan: null, install: null, changes: [], check: clean, tests: { before: null, after: null }, ...over });
const plan = (status: 'open' | 'approved' | 'cancelled') => ({
  status,
  proposedAt: 't',
  lines: [
    { summary: 'Number the 43 server tests T001 to T043', details: ['server/src/__tests__/todo.test.ts', 'server/src/__tests__/health.test.ts'] },
    { summary: 'Write a Run adapter', details: ['install with npm ci'] },
  ],
});
const page = (over: Partial<PageProps> = {}) =>
  renderToStaticMarkup(
    <ImportPage url="" busy={null} error={null} view={null} rows={null} notImported={false} onUrl={() => {}} onSubmit={() => {}} onApprove={() => {}} onCancel={() => {}} onInstall={() => {}} onBaseline={() => {}} onVerify={() => {}} {...over} />,
  );
/** Whether the button with this label is there and can be pressed. */
function button(html: string, label: string): 'missing' | 'disabled' | 'enabled' {
  const found = [...html.matchAll(/<button\b([^>]*)>([^<]*)<\/button>/g)].find((match) => match[2] === label);
  return !found ? 'missing' : /\bdisabled\b/.test(found[1]) ? 'disabled' : 'enabled';
}

describe('the page before anything is imported', () => {
  it('asks for a GitHub address, and nothing else', () => {
    const html = page();
    expect(html).toContain('Import a project');
    expect(html).toContain('placeholder="https://github.com/owner/repo"');
    expect(button(html, 'Import')).toBe('disabled');
    expect(html).not.toContain('Where it stands');
  });

  it('lets the person import once there is an address, and not while it is being imported', () => {
    expect(button(page({ url: 'https://github.com/a/b' }), 'Import')).toBe('enabled');
    expect(button(page({ url: 'https://github.com/a/b', busy: 'import' }), 'Importing…')).toBe('disabled');
  });

  it('says plainly when the open project was not imported', () => {
    expect(page({ notImported: true })).toContain('The open project was not imported');
  });

  it('shows an error where the person will see it', () => {
    expect(page({ error: 'Paste the address of a GitHub repository' })).toContain('role="alert">Paste the address of a GitHub repository');
  });

  it('says what Doppelgänger does and does not do with the code', () => {
    const html = page();
    expect(html).toContain('kept out of git');
    expect(html).toContain('never reads its code itself');
    expect(html).toContain('instead of guessing');
  });
});

describe('the plan', () => {
  it('shows each line with its details under it, and says the project\'s own code will run', () => {
    const html = page({ view: view({ plan: plan('open') }) });
    expect(html).toContain('Number the 43 server tests T001 to T043');
    expect(html).toContain('server/src/__tests__/todo.test.ts');
    expect(html).toContain('install with npm ci');
    expect(html).toMatch(/run the project(?:'|&#x27;)s own code on this machine/);
  });

  it('offers Approve and Cancel while it is open, and the other steps are not yet possible', () => {
    const html = page({ view: view({ plan: plan('open') }) });
    expect(button(html, 'Approve')).toBe('enabled');
    expect(button(html, 'Cancel')).toBe('enabled');
    expect(button(html, 'Install')).toBe('disabled');
    expect(button(html, 'Run tests (before)')).toBe('disabled');
    expect(button(html, 'Run tests again (after)')).toBe('disabled');
  });

  it('after Approve there is nothing left to approve, and installing and the before are open', () => {
    const html = page({ view: view({ plan: plan('approved') }) });
    expect(button(html, 'Approve')).toBe('disabled');
    expect(button(html, 'Install')).toBe('enabled');
    expect(button(html, 'Run tests (before)')).toBe('enabled');
  });

  it('shows no plan for a cancelled one', () => {
    expect(page({ view: view({ plan: plan('cancelled') }) })).not.toContain('The plan');
  });

  it('nothing can be pressed while something is running', () => {
    const html = page({ view: view({ plan: plan('open') }), busy: 'approve' });
    expect(button(html, 'Approve')).toBe('disabled');
    expect(button(html, 'Cancel')).toBe('disabled');
  });
});

describe('where it stands, and what happened', () => {
  it('lists the steps in order, marking the one that is next', () => {
    const html = page({ view: view({ plan: plan('open') }) });
    expect(html).toContain('imp-step is-done');
    expect(html).toContain('imp-step is-next');
    expect(html.indexOf('The agent proposes a plan')).toBeLessThan(html.indexOf('You approve it, once'));
    expect(html.indexOf('You approve it, once')).toBeLessThan(html.indexOf('Run the tests again, and compare'));
  });

  it('says why an install stopped', () => {
    const html = page({ view: view({ plan: plan('approved'), install: { ok: false, steps: [{ cwd: '.', argv: ['npm', 'ci'], exitCode: 1, tail: 'npm ERR! code ERESOLVE\nERESOLVE could not resolve' }], stopped: 'npm ci exited with code 1' } }) });
    expect(html).toContain('npm ci exited with code 1');
    expect(html).toContain('ERESOLVE could not resolve');
    expect(button(html, 'Install')).toBe('enabled');
  });

  it('says the before and after are the same, or what differs', () => {
    const same = page({ view: view({ plan: plan('approved'), tests: { before: counts, after: counts, comparison: { same: true, before: counts, after: counts, differences: [] } } }) });
    expect(same).toContain('The same 43 tests, with the same results, before and after.');
    const different = page({ view: view({ plan: plan('approved'), tests: { before: counts, after: counts, comparison: { same: false, before: counts, after: counts, differences: [{ file: 'f', name: 'adds a todo', before: 'passed', after: 'failed' }] } } }) });
    expect(different).toContain('Not the same: adds a todo: passed before, failed after.');
    expect(different).toContain('imp-bad');
  });

  it('says which flaky tests were left out of the comparison', () => {
    const html = page({ view: view({ plan: plan('approved'), tests: { before: counts, after: counts, comparison: { same: true, before: counts, after: counts, differences: [], ignored: [{ file: 'f', name: 'sometimes fails', before: 'failed', after: 'passed' }] } } }) });
    expect(html).toContain('1 test that pass and fail on their own was left out of the comparison: sometimes fails');
    expect(html).toContain('The same 43 tests, with the same results, before and after.');
  });

  it('for a project with no tests, says the test steps are skipped and offers no test buttons', () => {
    const html = page({ view: view({ plan: plan('approved'), install: { ok: true, steps: [] }, testCount: 0 }) });
    expect(html).toContain('Skipped: the project has no tests');
    expect(button(html, 'Run tests (before)')).toBe('disabled');
    expect(button(html, 'Run tests again (after)')).toBe('disabled');
  });

  it('shows the log, each change with its files and why', () => {
    const html = page({ view: view({ changes: [{ id: 1, at: 't', adapter: 'tests', files: ['server/test/a.test.ts', 'server/test/b.test.ts'], reason: 'number the tests' }] }) });
    expect(html).toContain('<strong>tests</strong>: number the tests');
    expect(html).toContain('server/test/a.test.ts, server/test/b.test.ts');
  });

  it('says there is nothing yet, rather than showing an empty list', () => {
    expect(page({ view: view() })).toContain('Nothing yet. The agent logs each change here');
  });

  it('shows what is wrong with the changes where the person will see it', () => {
    const html = page({ view: view({ check: { ok: false, changed: ['server/src/x.ts'], unlogged: [], loggedButUnchanged: [], outsideTests: ['server/src/x.ts'] } }) });
    expect(html).toContain('role="alert">1 file of the app itself changed, and only test files may: server/src/x.ts');
  });
});

describe('the accuracy table', () => {
  const row = (over: object) => ({ what: 'routes' as const, appHas: 12, found: 11, percent: 92, method: 'each router call', adapter: { type: 'routes', status: 'ok' }, ...over });

  it('sets what the app has beside what was found, with how it was counted', () => {
    const html = page({ view: view(), rows: [row({})] });
    expect(html).toContain('How much it reads');
    expect(html).toContain('11 of 12 (92%)');
    expect(html).toContain('each router call');
    expect(html).toContain('approximate');
  });

  it('shows an adapter that is not working in its own words, in red', () => {
    const html = page({ view: view(), rows: [row({ found: null, percent: null, adapter: { type: 'routes', status: 'unavailable', reason: 'routes are built from a variable' } })] });
    expect(html).toContain('unavailable: routes are built from a variable');
    expect(html).toContain('imp-bad');
  });

  it('is left out when there is nothing to compare', () => {
    expect(page({ view: view(), rows: [] })).not.toContain('How much it reads');
  });
});
