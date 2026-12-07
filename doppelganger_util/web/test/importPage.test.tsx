import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImportPage, type PageProps } from '../src/ImportView';
import type { Activity, AdaptationView } from '../src/importFlow';

// What the Import page shows, drawn from a state, and which buttons are there to press. No browser: the page is drawn to
// markup and read. The person has two things to do, paste an address and approve a plan; the test makes sure nothing else
// is asked of them, and that the page looks like the rest of the app (it uses the start screen's own classes).

const clean = { ok: true, changed: [], unlogged: [], loggedButUnchanged: [], outsideTests: [] };
const counts = { at: 't', total: 43, passed: 43, failed: 0, skipped: 0 };
const view = (over: Partial<AdaptationView> = {}): AdaptationView => ({ plan: null, install: null, changes: [], check: clean, tests: { before: null, after: null }, ...over });
const plan = (status: 'open' | 'approved' | 'cancelled') => ({
  status,
  proposedAt: 't',
  lines: [
    { summary: 'Number the 43 server tests T001 to T043', details: ['server/src/__tests__/todo.test.ts', 'server/src/__tests__/health.test.ts'] },
    { summary: 'Write a Run adapter', details: ['Installs: npm ci in server/'] },
  ],
});
const page = (over: Partial<PageProps> = {}) =>
  renderToStaticMarkup(
    <ImportPage url="" busy={null} error={null} view={null} rows={null} name="TripN" starting={false} activity={null} adding={false} onUrl={() => {}} onSubmit={() => {}} onApprove={() => {}} onCancel={() => {}} onSaveKey={async () => {}} onOpen={() => {}} onAdd={() => {}} {...over} />,
  );
/** Whether the button with this label is there and can be pressed. The label may be followed by the arrow. */
function button(html: string, label: string): 'missing' | 'disabled' | 'enabled' {
  const found = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)].find((match) => match[2].replace(/<[^>]*>/g, '').replace('→', '').trim() === label);
  return !found ? 'missing' : /\bdisabled\b/.test(found[1]) ? 'disabled' : 'enabled';
}

describe('the page looks like the rest of the app', () => {
  it('is built from the start screen\'s own pieces: its heading, prompt box, steps and buttons', () => {
    const start = page();
    expect(start).toContain('ws-root ws-composer');
    expect(start).toContain('class="ws-hero"');
    expect(start).toContain('ws-prompt-box');
    expect(start).toContain('class="ws-send"');
    const progress = page({ view: view({ plan: plan('open') }) });
    expect(progress).toContain('ws-steps');
    expect(progress).toContain('ws-s-ico');
    expect(progress).toContain('ws-btn ws-primary ws-cta');
    expect(progress).toContain('class="ws-home-title"');
  });

  it('brings in no colors or fonts of its own to the markup', () => {
    expect(page({ view: view({ plan: plan('open') }) })).not.toMatch(/style="[^"]*(color|font)/);
  });
});

describe('before anything is imported', () => {
  it('asks for a GitHub address, in the prompt box, and nothing else', () => {
    const html = page();
    expect(html).toContain('Bring in an app');
    expect(html).toContain('placeholder="https://github.com/owner/repo"');
    expect(html).toContain('kept out of git');
    expect(html).not.toContain('The agent reads the project');
  });

  it('the send button waits for an address, and for an import to finish', () => {
    expect(page()).toMatch(/<button class="ws-send"[^>]*disabled/);
    expect(page({ url: 'https://github.com/a/b' })).not.toMatch(/<button class="ws-send"[^>]*disabled/);
    expect(page({ url: 'https://github.com/a/b', busy: 'import' })).toMatch(/<button class="ws-send"[^>]*disabled/);
    expect(page({ busy: 'import' })).toContain('Bringing it in…');
  });

  it('shows an error where the person will see it', () => {
    expect(page({ error: 'Paste the address of a GitHub repository' })).toContain('role="alert">Paste the address of a GitHub repository');
  });

  it('says what Doppelgänger does with the app, and that it is honest about what it can\'t read', () => {
    const html = page();
    expect(html).toContain('reads the app only through them');
    expect(html).toContain('can&#x27;t read something exactly');
  });

  it('shows the address box again for another app, with its own heading', () => {
    expect(page({ view: view(), adding: true })).toContain('Bring in another app');
    expect(page({ view: view(), adding: false })).not.toContain('Bring in another app');
  });
});

describe('the instant the button is pressed', () => {
  it('answers at once: the project\'s name, and the first step under way, not the address box again', () => {
    const html = page({ starting: true, name: 'TripN', url: '', busy: 'import' });
    expect(html).toContain('>TripN</h1>');
    expect(html).toContain('The project is brought in from GitHub');
    expect(html).toContain('Downloading it. This takes a few seconds.');
    expect(html).toContain('ws-s-spin');
    expect(html).not.toContain('ws-prompt-box');
  });

  it('shows why when it did not come in', () => {
    expect(page({ starting: true, error: 'Could not clone https://github.com/a/b' })).toContain('role="alert">Could not clone https://github.com/a/b');
  });
});

describe('what the agent is doing, live', () => {
  const working = (over: Partial<Activity> = {}): Activity => ({ working: true, tools: [], text: '', ...over });
  const mid = (activity: Activity | null) => page({ view: view({ plan: null }), activity });

  it('shows it is working the moment the agent is asked, before it has done anything', () => {
    const html = mid(working());
    expect(html).toContain('aria-label="What the agent is doing"');
    expect(html).toContain('The agent is working');
    expect(html).toContain('Starting up…');
  });

  it('shows what it is looking at, in words, with the file, as the same chips the agent panel uses', () => {
    const html = mid(working({ tools: [{ label: 'Looking for files', on: '**/*.ts' }, { label: 'Reading', on: 'server/src/app.ts' }] }));
    expect(html).toContain('class="ws-tool-chip"');
    expect(html).toContain('<span>Reading</span>');
    expect(html).toContain('<code>server/src/app.ts</code>');
    expect(html).not.toContain('Starting up…');
  });

  it('shows the words as they arrive, with a cursor while it is still typing', () => {
    const html = mid(working({ text: 'It is an Express server with' }));
    expect(html).toContain('It is an Express server with');
    expect(html).toContain('ws-imp-live ws-typing');
  });

  it('has no cursor, and says it is waiting, once it has stopped', () => {
    const html = mid({ working: false, tools: [], text: 'I have written a plan.' });
    expect(html).toContain('The agent has stopped and is waiting');
    expect(html).toContain('I have written a plan.');
    expect(html).not.toContain('ws-typing');
  });

  it('shows nothing when the agent has not been asked anything, and nothing once it is done', () => {
    expect(mid(null)).not.toContain('What the agent is doing');
    const done = page({ view: view({ plan: plan('approved'), finished: { at: 't', summary: 'Done.' } }), activity: working({ text: 'x' }) });
    expect(done).not.toContain('What the agent is doing');
  });

  it('escapes what the agent wrote, so it can not put markup on the page', () => {
    const html = mid(working({ text: '<img src=x onerror=alert(1)>', tools: [{ label: 'Reading', on: '<script>x</script>' }] }));
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('the one thing the person does: approve the plan', () => {
  it('shows each plan line with its details under it, and says the app\'s own code will run and not be changed', () => {
    const html = page({ view: view({ plan: plan('open') }) });
    expect(html).toContain('Number the 43 server tests T001 to T043');
    expect(html).toContain('server/src/__tests__/todo.test.ts');
    expect(html).toContain('Installs: npm ci in server/');
    expect(html).toMatch(/run the app(?:'|&#x27;)s own code on this machine/);
    expect(html).toMatch(/never the app(?:'|&#x27;)s own code/);
  });

  it('offers Approve and Cancel, and nothing about installing or running tests: the agent does those', () => {
    const html = page({ view: view({ plan: plan('open') }) });
    expect(button(html, 'Approve')).toBe('enabled');
    expect(button(html, 'Cancel')).toBe('enabled');
    for (const label of ['Install', 'Run tests (before)', 'Run tests again (after)']) expect(button(html, label), label).toBe('missing');
  });

  it('after Approve there is no plan card and no button to press', () => {
    const html = page({ view: view({ plan: plan('approved') }) });
    expect(html).not.toContain('aria-label="The plan"');
    expect(button(html, 'Approve')).toBe('missing');
  });

  it('shows no plan for a cancelled one', () => {
    expect(page({ view: view({ plan: plan('cancelled') }) })).not.toContain('aria-label="The plan"');
  });

  it('the buttons wait while something is happening', () => {
    const html = page({ view: view({ plan: plan('open') }), busy: 'approve' });
    expect(button(html, 'Approve')).toBe('disabled');
    expect(button(html, 'Cancel')).toBe('disabled');
  });
});

describe('how it is going', () => {
  it('names the project, and lists the steps in order with what is happening in each', () => {
    const html = page({ view: view({ plan: plan('approved'), install: { ok: true, steps: [] }, adapters: [{ type: 'run', status: 'ok' }, { type: 'graph', status: 'ok' }] }) });
    expect(html).toContain('>TripN</h1>');
    expect(html).toContain('Importing');
    expect(html.indexOf('The project is brought in from GitHub')).toBeLessThan(html.indexOf('The agent reads the project'));
    expect(html.indexOf('The agent reads the project')).toBeLessThan(html.indexOf('You approve the plan'));
    expect(html.indexOf('You approve the plan')).toBeLessThan(html.indexOf('The project is installed'));
    expect(html.indexOf('The project is installed')).toBeLessThan(html.indexOf('The agent writes the adapters'));
    expect(html).toContain('2 of 2 adapters working');
    expect(html).toContain('ws-s-spin');
  });

  it('says why an install stopped', () => {
    const html = page({ view: view({ plan: plan('approved'), install: { ok: false, steps: [], stopped: 'npm ci exited with code 1' } }) });
    expect(html).toContain('Stopped: npm ci exited with code 1. The agent will try to fix it.');
  });

  it('says when a project has no tests to check', () => {
    expect(page({ view: view({ plan: plan('approved'), install: { ok: true, steps: [] }, testCount: 0 }) })).toContain('No tests to check');
  });

  it('says the before and after are the same, or what differs, and which flaky tests were left out', () => {
    const same = { same: true, before: counts, after: counts, differences: [], ignored: [{ file: 'f', name: 'sometimes fails', before: 'failed', after: 'passed' }] };
    const html = page({ view: view({ plan: plan('approved'), install: { ok: true, steps: [] }, tests: { before: counts, after: counts, comparison: same } }) });
    expect(html).toContain('Tests: the same 43, with the same results, before and after');
    expect(html).toContain('1 test that pass and fail on their own was left out of the comparison: sometimes fails');
    const different = { same: false, before: counts, after: counts, differences: [{ file: 'f', name: 'adds a todo', before: 'passed', after: 'failed' }] };
    const bad = page({ view: view({ plan: plan('approved'), tests: { before: counts, after: counts, comparison: different } }) });
    expect(bad).toContain('adds a todo: passed before, failed after');
    expect(bad).toContain('role="alert"');
  });

  it('shows what is wrong with the changes where the person will see it', () => {
    const html = page({ view: view({ check: { ok: false, changed: ['server/src/x.ts'], unlogged: [], loggedButUnchanged: [], outsideTests: ['server/src/x.ts'] } }) });
    expect(html).toContain('role="alert">1 file of the app itself changed, and only test files may: server/src/x.ts');
  });

  it('keeps what the agent changed out of the way, until asked', () => {
    const html = page({ view: view({ changes: [{ id: 1, at: 't', adapter: 'tests', files: ['server/test/a.test.ts'], reason: 'number the tests' }] }) });
    expect(html).toContain('<details class="ws-imp-card ws-imp-log">');
    expect(html).toContain('What the agent changed (1)');
    expect(html).toContain('<strong>tests</strong>: number the tests');
  });
});

describe('when the agent is done', () => {
  const finished = { at: 't', summary: 'Read the routes and the schema. The buttons that call context functions could not be followed.' };
  const done = (over: Partial<AdaptationView> = {}) => page({ view: view({ plan: plan('approved'), install: { ok: true, steps: [] }, finished, ...over }) });

  it('says it is ready, in the agent\'s own words, and offers to open the project', () => {
    const html = done();
    expect(html).toContain('Imported');
    expect(html).toContain('TripN is ready.');
    expect(html).toContain('The buttons that call context functions could not be followed.');
    expect(button(html, 'Open in the Workstation')).toBe('enabled');
  });

  it('shows nothing like that before it is done', () => {
    const html = page({ view: view({ plan: plan('approved') }) });
    expect(html).not.toContain('is ready.');
    expect(button(html, 'Open in the Workstation')).toBe('missing');
  });

  it('has no Approve once it is done, even if the plan was left open', () => {
    expect(button(page({ view: view({ plan: plan('open'), finished }) }), 'Approve')).toBe('missing');
  });
});

describe('the keys the app needs', () => {
  const keys = [
    { name: 'MONGO_URI', why: 'the server cannot start without it', fallback: false, set: false },
    { name: 'JWT_SECRET', why: 'logging in and every signed-in request', fallback: false, set: true },
    { name: 'PORT', why: 'the port it listens on', fallback: true, set: false },
  ];
  const approved = (over: Partial<AdaptationView> = {}) => page({ view: view({ plan: plan('approved'), keys, ...over }) });

  it('asks for the keys the app cannot do without, with why, in a password box, and says they stay on this machine', () => {
    const html = approved();
    expect(html).toContain('aria-label="Keys the app needs"');
    expect(html).toContain('<code>MONGO_URI</code>');
    expect(html).toContain('the server cannot start without it');
    expect(html).toMatch(/<input[^>]*type="password"[^>]*aria-label="MONGO_URI"/);
    expect(html).toContain('kept only on this machine');
    expect(html).toContain('out of git');
  });

  it('shows a key that is given as given, with no box and no value, and leaves out one the app works without', () => {
    const html = approved();
    expect(html).toContain('<code>JWT_SECRET</code>');
    expect(html).toContain('Given');
    expect(html).not.toMatch(/aria-label="JWT_SECRET"/);
    expect(html).not.toContain('PORT');
  });

  it('says so when all are given, and offers no box', () => {
    const html = approved({ keys: keys.map((key) => ({ ...key, set: true })) });
    expect(html).toContain('All given.');
    expect(html).not.toContain('type="password"');
  });

  it('is not shown before the plan is approved, nor for an app that needs nothing', () => {
    expect(page({ view: view({ plan: plan('open'), keys }) })).not.toContain('Keys the app needs');
    expect(approved({ keys: [] })).not.toContain('Keys the app needs');
    expect(approved({ keys: [keys[2]] })).not.toContain('Keys the app needs');
  });

  it('the Save button waits while something is happening', () => {
    expect(page({ view: view({ plan: plan('approved'), keys }), busy: 'key' })).toMatch(/<input[^>]*disabled/);
  });
});

describe('the accuracy table', () => {
  // Some adapter works: there is something to compare.
  const working = () => view({ adapters: [{ type: 'run', status: 'ok' }] });
  const row = (over: object) => ({ what: 'routes' as const, appHas: 12, found: 11, percent: 92, method: 'each router call', adapter: { type: 'routes', status: 'ok' }, ...over });

  it('sets what the app has beside what was found, and says how it was counted', () => {
    const html = page({ view: working(), rows: [row({})] });
    expect(html).toContain('How much it reads');
    expect(html).toContain('11 of 12 (92%)');
    expect(html).toContain('title="each router call"');
    expect(html).toContain('approximate');
  });

  it('shows an adapter that is not working in its own words, in red', () => {
    const html = page({ view: working(), rows: [row({ found: null, percent: null, adapter: { type: 'routes', status: 'unavailable', reason: 'routes are built from a variable' } })] });
    expect(html).toContain('unavailable: routes are built from a variable');
    expect(html).toContain('ws-imp-bad');
  });

  it('is left out until an adapter works, so the person is not shown a table of "missing" before there are any', () => {
    expect(page({ view: view({ plan: plan('open') }), rows: [row({ found: null, percent: null, adapter: { type: 'routes', status: 'missing', reason: 'the project lists no routes adapter' } })] })).not.toContain('How much it reads');
    expect(page({ view: view({ adapters: [{ type: 'run', status: 'unavailable', reason: 'x' }] }), rows: [row({})] })).not.toContain('How much it reads');
  });

  it('is shown once the agent is done, whatever the adapters say', () => {
    expect(page({ view: view({ finished: { at: 't', summary: 'Done.' } }), rows: [row({})] })).toContain('How much it reads');
  });

  it('is left out when there is nothing to compare', () => {
    expect(page({ view: working(), rows: [] })).not.toContain('How much it reads');
  });
});
