import { describe, expect, it } from 'vitest';
import { ADAPTER_TYPES, checkOutput, contractName, type AdapterType } from '../src/contracts';
import { MINIMAL } from './helpers';

const doc = (type: AdapterType, fields: Record<string, unknown> = MINIMAL[type]) => ({ contract: contractName(type), ...fields });
const problems = (type: AdapterType, value: unknown): string[] => {
  const checked = checkOutput(type, value);
  return checked.ok ? [] : checked.problems;
};

describe('every type', () => {
  it.each(ADAPTER_TYPES)('%s accepts its smallest output', (type) => {
    expect(checkOutput(type, doc(type))).toEqual({ ok: true });
  });

  it.each(ADAPTER_TYPES)('%s refuses another type\'s contract line', (type) => {
    const other = ADAPTER_TYPES.find((candidate) => candidate !== type)!;
    expect(problems(type, doc(other, MINIMAL[type]))[0]).toContain(`must be "${contractName(type)}"`);
  });

  it.each(ADAPTER_TYPES)('%s refuses an old version of the contract', (type) => {
    expect(problems(type, { ...MINIMAL[type], contract: `${type}@0` })[0]).toContain('contract');
  });

  it.each(ADAPTER_TYPES)('%s can say it is unavailable, with a reason', (type) => {
    expect(checkOutput(type, { contract: contractName(type), unavailable: 'the schema is not in the project' })).toEqual({ ok: true, unavailable: 'the schema is not in the project' });
    expect(problems(type, { contract: contractName(type), unavailable: '  ' })[0]).toContain('must say why');
  });

  it.each([null, 'text', 3, [], undefined])('refuses %j as an output', (value) => {
    expect(problems('graph', value)).toEqual(['the output must be one JSON object']);
  });
});

describe('what each contract insists on', () => {
  it('run: commands are argument lists, never shell strings', () => {
    expect(problems('run', doc('run', { ...MINIMAL.run, install: [{ cwd: '.', argv: 'npm ci' }] }))[0]).toContain('argument list');
    expect(problems('run', doc('run', { ...MINIMAL.run, install: [{ cwd: '.', argv: [] }] }))[0]).toContain('non-empty');
    expect(checkOutput('run', doc('run', { ...MINIMAL.run, install: [{ cwd: 'server', argv: ['npm', 'ci'] }] }))).toEqual({ ok: true });
  });

  it('run: a start step needs a way to tell it is up', () => {
    const start = { name: 'server', cwd: 'server', argv: ['npm', 'start'] };
    expect(problems('run', doc('run', { ...MINIMAL.run, start: [start] })).join()).toContain('needs a url or a port');
    expect(checkOutput('run', doc('run', { ...MINIMAL.run, start: [{ ...start, ready: { port: '{serverPort}' } }] }))).toEqual({ ok: true });
  });

  it('run: needs are names with a reason', () => {
    expect(problems('run', doc('run', { ...MINIMAL.run, needs: [{ name: 'SUPABASE_KEY' }] })).join()).toContain('why');
  });

  it('graph: nodes need a phase and a [start, end] range', () => {
    const graph = { ...(MINIMAL.graph.graph as object), nodes: { 'a#f': { package: 'server', file: 'a.ts', lines: [1], owner: null, role: 'plain', phase: 'later' } } };
    const found = problems('graph', doc('graph', { graph })).join('\n');
    expect(found).toContain('graph.nodes.a#f.lines');
    expect(found).toContain('graph.nodes.a#f.phase');
  });

  it('graph: unresolved entries must say why', () => {
    const graph = { ...(MINIMAL.graph.graph as object), unresolved: { 'a#f': [{ line: 3, code: 'x()' }] } };
    expect(problems('graph', doc('graph', { graph })).join()).toContain('saying why it could not be read');
  });

  it('routes: complete paths and upper-case methods', () => {
    const routes = (route: object) => doc('routes', { routes: [route], unresolved: [] });
    expect(problems('routes', routes({ method: 'get', path: '/todos', handler: null }))[0]).toContain('upper-case');
    expect(problems('routes', routes({ method: 'GET', path: 'todos', handler: null }))[0]).toContain('starting with /');
    expect(checkOutput('routes', routes({ method: 'GET', path: '/api-docs', handler: null }))).toEqual({ ok: true });
  });

  it('interactions: every action says what it calls and what it could not read', () => {
    const one = { key: 'a#B/Button/onPress', file: 'a.tsx', line: 1, component: 'B', element: 'Button', name: 'Save', nameFrom: 'text', event: 'onPress', data: [], handler: null, calls: ['POST /todos'], unresolved: [] };
    expect(checkOutput('interactions', doc('interactions', { interactions: [one] }))).toEqual({ ok: true });
    expect(problems('interactions', doc('interactions', { interactions: [{ ...one, calls: 'POST /todos' }] })).join()).toContain('calls');
    expect(problems('interactions', doc('interactions', { interactions: [{ ...one, nameFrom: 'guess' }] })).join()).toContain('nameFrom');
  });

  it('screens: an unlisted screen needs its file and component', () => {
    const screens = { screens: [], unlisted: [{ name: 'X', title: 'X', file: null, component: null }], problems: [] };
    expect(problems('screens', doc('screens', { screens })).join()).toContain('needs file and component');
  });

  it('database-schema: MongoDB may say the application enforces it', () => {
    const tables = [{ name: 'trips', columns: [{ name: 'title', type: 'String' }] }];
    expect(checkOutput('database-schema', doc('database-schema', { tables, enforcedBy: 'application' }))).toEqual({ ok: true });
    expect(problems('database-schema', doc('database-schema', { tables, enforcedBy: 'maybe' }))[0]).toContain('enforcedBy');
  });

  it('database-rows: every row has one cell per column', () => {
    expect(problems('database-rows', doc('database-rows', { columns: ['a', 'b'], rows: [[1]], total: 1 })).join()).toContain('2 cells');
  });

  it('tests: none is only an answer if it says what was searched', () => {
    const empty = { tests: [], unnumbered: [], duplicates: [], unstructured: [] };
    expect(problems('tests', doc('tests', { tests: empty })).join()).toContain('must say what was searched');
    expect(problems('tests', doc('tests', { tests: empty, searched: [] })).join()).toContain('must say what was searched');
    expect(checkOutput('tests', doc('tests', { tests: empty, searched: ['**/*.test.ts in server'] }))).toEqual({ ok: true });
    expect(problems('tests', doc('tests', { tests: empty, searched: 'x' })).join()).toContain('searched');
  });

  it('tests: numbers look like T001', () => {
    const list = { tests: [{ id: 'T1', name: 'x', package: 'server', file: 'a.ts', line: 1, kind: 'unit', spec: null, problems: [] }], unnumbered: [], duplicates: [], unstructured: [] };
    expect(problems('tests', doc('tests', { tests: list })).join()).toContain('T and three digits');
  });

  it('test-results: says which app functions ran, or that it cannot', () => {
    const result = { id: 'T001', name: 'x', file: 'a.ts', status: 'passed', durationMs: 3, ran: 'unavailable', testsApp: null };
    expect(checkOutput('test-results', doc('test-results', { results: [result] }))).toEqual({ ok: true });
    expect(problems('test-results', doc('test-results', { results: [{ ...result, status: 'ok' }] })).join()).toContain('passed, failed or skipped');
    expect(problems('test-results', doc('test-results', { results: [{ ...result, ran: [{ file: 'a.ts' }] }] })).join()).toContain('needs file, line, name and count');
  });

  it('test-results: carries what each request got back, and the functions that ran during it', () => {
    const result = { id: 'T001', name: 'x', file: 'a.ts', status: 'passed', durationMs: 3, ran: [], testsApp: false };
    const fn = { file: 'a.ts', line: 1, name: 'f', count: 1 };
    const steps = [{ status: 200, body: { ok: true }, ran: [fn] }, { status: 404, body: null }];
    expect(checkOutput('test-results', doc('test-results', { results: [{ ...result, steps, value: 3 }] }))).toEqual({ ok: true });
    expect(problems('test-results', doc('test-results', { results: [{ ...result, steps: [{ status: '200', body: 1 }] }] })).join()).toContain('steps[0].status');
    expect(problems('test-results', doc('test-results', { results: [{ ...result, steps: [{ status: 200, body: 1, ran: [{ file: 'a.ts' }] }] }] })).join()).toContain('steps[0].ran[0]');
    expect(problems('test-results', doc('test-results', { results: [{ ...result, steps: 'none' }] })).join()).toContain('steps');
  });

  it('stops listing after twenty problems', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`n${i}`, 'x']));
    expect(problems('table-use', doc('table-use', { tables: many })).length).toBe(20);
  });
});
