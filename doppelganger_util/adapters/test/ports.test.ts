import { describe, expect, it } from 'vitest';
import { fillPorts, fillRun, fillStep, readyPort, type RunOutput } from '../src';

describe('ports', () => {
  const run: RunOutput = {
    install: [],
    start: [
      { name: 'server', cwd: 'server', argv: ['node', 'x.js', '--port={serverPort}'], env: { PORT: '{serverPort}', API: 'http://localhost:{serverPort}' }, ready: { port: '{serverPort}' } },
      { name: 'web', cwd: 'web', argv: ['node', 'y.js'], ready: { url: 'http://localhost:{clientPort}/health' } },
    ],
    web: { url: 'http://localhost:{clientPort}' },
    needs: [],
  };

  it('fills the ports into arguments, environment, ready checks and the page address', () => {
    const filled = fillRun(run, { server: 3000, client: 8081 });
    expect(filled.start[0]).toMatchObject({ argv: ['node', 'x.js', '--port=3000'], env: { PORT: '3000', API: 'http://localhost:3000' }, ready: { port: '3000' } });
    expect(filled.start[1].ready).toEqual({ url: 'http://localhost:8081/health' });
    expect(filled.web).toEqual({ url: 'http://localhost:8081' });
    expect(run.start[0].argv[2]).toBe('--port={serverPort}');
  });

  it('fills one step the same way, and leaves a step with no environment without one', () => {
    expect(fillStep(run.start[0], { server: 4100, client: 4200 })).toEqual({ name: 'server', cwd: 'server', argv: ['node', 'x.js', '--port=4100'], env: { PORT: '4100', API: 'http://localhost:4100' }, ready: { port: '4100' } });
    expect(fillStep(run.start[1], { server: 4100, client: 4200 })).toEqual({ name: 'web', cwd: 'web', argv: ['node', 'y.js'], ready: { url: 'http://localhost:4200/health' } });
  });

  it('a project with no page has none after filling', () => {
    expect(fillRun({ ...run, web: null }, { server: 3000, client: 8081 }).web).toBeNull();
  });

  it('says which port a step listens on, once filled in', () => {
    const filled = fillRun(run, { server: 3000, client: 8081 });
    expect(filled.start.map(readyPort)).toEqual([3000, 8081]);
    expect(readyPort({ name: 'x', cwd: '.', argv: ['a'], ready: { url: 'https://example.com/' } })).toBeNull();
    expect(readyPort({ name: 'x', cwd: '.', argv: ['a'], ready: { url: 'not a url' } })).toBeNull();
    expect(readyPort({ name: 'x', cwd: '.', argv: ['a'], ready: { port: '{serverPort}' } })).toBeNull();
  });

  it('fills every occurrence', () => {
    expect(fillPorts('{serverPort}-{serverPort}-{clientPort}', { server: 1, client: 2 })).toBe('1-1-2');
  });
});
