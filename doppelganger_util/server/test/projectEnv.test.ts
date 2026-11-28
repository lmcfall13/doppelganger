import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvError, envFile, keyStatus, neededEnv, readEnv, setEnv } from '../src/projectEnv';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});
const project = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-env-'));
  cleanup.push(dir);
  return dir;
};
const status = (fn: () => unknown): number | undefined => {
  try {
    fn();
  } catch (error) {
    return error instanceof EnvError ? error.status : -1;
  }
};
const needs = [
  { name: 'MONGO_URI', why: 'the server cannot start without it' },
  { name: 'JWT_SECRET', why: 'logging in' },
  { name: 'PORT', why: 'the port', fallback: true },
];

describe('the keys file', () => {
  it('is empty before anything is given', () => expect(readEnv(project())).toEqual({}));

  it('saves a value, keeps the others, and replaces one given again', () => {
    const dir = project();
    setEnv(dir, 'MONGO_URI', 'mongodb://localhost/trips');
    setEnv(dir, 'JWT_SECRET', 's3cret');
    setEnv(dir, 'MONGO_URI', 'mongodb://other/trips');
    expect(readEnv(dir)).toEqual({ MONGO_URI: 'mongodb://other/trips', JWT_SECRET: 's3cret' });
  });

  it('is readable only by the person: nobody else on the machine can see a secret', () => {
    const dir = project();
    setEnv(dir, 'JWT_SECRET', 's3cret');
    expect(statSync(envFile(dir)).mode & 0o777).toBe(0o600);
    setEnv(dir, 'MONGO_URI', 'x');
    expect(statSync(envFile(dir)).mode & 0o777).toBe(0o600);
  });

  it('keeps a value with an equals sign, spaces and quotes inside it', () => {
    const dir = project();
    setEnv(dir, 'MONGO_URI', 'mongodb+srv://u:p=ss word@cluster/db?retryWrites=true&w=majority');
    expect(readEnv(dir).MONGO_URI).toBe('mongodb+srv://u:p=ss word@cluster/db?retryWrites=true&w=majority');
  });

  it('reads a file written by hand: comments, blank lines, quotes, and lines that are not a name', () => {
    const dir = project();
    mkdirSync(path.dirname(envFile(dir)), { recursive: true });
    writeFileSync(envFile(dir), `# keys\n\nMONGO_URI="mongodb://a"\nJWT_SECRET='b'\nnot a name=1\n=nothing\n1BAD=2\nPLAIN = c \n`);
    expect(readEnv(dir)).toEqual({ MONGO_URI: 'mongodb://a', JWT_SECRET: 'b', PLAIN: 'c' });
  });

  it.each([
    ['', 'x'],
    ['has space', 'x'],
    ['1STARTS_WITH_A_DIGIT', 'x'],
    ['A=B', 'x'],
    ['NAME\nOTHER', 'x'],
    [5, 'x'],
    ['OK', ''],
    ['OK', 5],
    ['OK', 'line one\nline two'],
    ['OK', 'has\0nul'],
    ['OK', 'x'.repeat(4001)],
  ])('refuses %j = %j', (name, value) => {
    const dir = project();
    expect(status(() => setEnv(dir, name, value))).toBe(400);
    expect(readEnv(dir)).toEqual({});
  });
});

describe('which keys are given, without their values', () => {
  it('says for each key the app needs whether it has been given, and why it is needed, and never the value', () => {
    const dir = project();
    setEnv(dir, 'MONGO_URI', 'mongodb://secret-host/db');
    const found = keyStatus(dir, needs);
    expect(found).toEqual([
      { name: 'MONGO_URI', why: 'the server cannot start without it', fallback: false, set: true },
      { name: 'JWT_SECRET', why: 'logging in', fallback: false, set: false },
      { name: 'PORT', why: 'the port', fallback: true, set: false },
    ]);
    expect(JSON.stringify(found)).not.toContain('secret-host');
  });

  it('counts an empty value as not given', () => {
    const dir = project();
    mkdirSync(path.dirname(envFile(dir)), { recursive: true });
    writeFileSync(envFile(dir), 'MONGO_URI=\n');
    expect(keyStatus(dir, needs)[0].set).toBe(false);
  });
});

describe('what the app is given', () => {
  it('the keys the person gave, for the names the Run adapter needs, and no others', () => {
    const dir = project();
    setEnv(dir, 'MONGO_URI', 'mongodb://a');
    setEnv(dir, 'AWS_SECRET_ACCESS_KEY', 'something unrelated');
    setEnv(dir, 'JWT_SECRET', 'b');
    expect(neededEnv(dir, needs)).toEqual({ MONGO_URI: 'mongodb://a', JWT_SECRET: 'b' });
  });

  it('is nothing when nothing was given, or the app needs nothing', () => {
    const dir = project();
    expect(neededEnv(dir, needs)).toEqual({});
    setEnv(dir, 'MONGO_URI', 'x');
    expect(neededEnv(dir, [])).toEqual({});
  });
});

describe('the file itself', () => {
  it('says what it is for, at the top', () => {
    const dir = project();
    setEnv(dir, 'A', '1');
    expect(readFileSync(envFile(dir), 'utf8')).toMatch(/^# Keys for this app/);
  });
});
