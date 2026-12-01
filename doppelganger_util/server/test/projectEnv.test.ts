import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvError, envFile, keysDir, keysFor, keyStatus, neededEnv, readEnv, setEnv } from '../src/projectEnv';
import { testKeysDir } from './helpers/keys';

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
/** True when `file` is `dir` or inside it. */
const inside = (dir: string, file: string) => {
  const relative = path.relative(dir, file);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

describe('where the keys are kept', () => {
  it('in the person\'s home folder, unless DG_KEYS_DIR names another', () => {
    const given = process.env.DG_KEYS_DIR;
    delete process.env.DG_KEYS_DIR;
    try {
      expect(keysDir()).toBe(path.join(homedir(), '.doppelganger', 'keys'));
    } finally {
      process.env.DG_KEYS_DIR = given;
    }
    expect(keysDir()).toBe(path.resolve(testKeysDir));
  });

  it('outside the project: one file in the keys folder, and nothing in the project\'s own', () => {
    const dir = project();
    setEnv(dir, 'JWT_SECRET', 's3cret');
    expect(path.dirname(envFile(dir))).toBe(keysDir());
    expect(inside(dir, envFile(dir))).toBe(false);
    expect(inside(dir, keysDir())).toBe(false);
    expect(readdirSync(dir)).toEqual([]);
    expect(readFileSync(envFile(dir), 'utf8')).toContain('JWT_SECRET=s3cret');
  });

  it('in a file named after the project\'s folder, and two folders of the same name do not share keys', () => {
    const [one, two] = [path.join(project(), 'app'), path.join(project(), 'app')];
    mkdirSync(one);
    mkdirSync(two);
    setEnv(one, 'KEY', 'for the first');
    expect(path.basename(envFile(one))).toMatch(/^app-[0-9a-f]{8}\.env$/);
    expect(envFile(two)).not.toBe(envFile(one));
    expect(readEnv(two)).toEqual({});
    expect(readEnv(one)).toEqual({ KEY: 'for the first' });
  });
});

describe('keys given before they were kept outside the project', () => {
  const old = (dir: string) => path.join(dir, '.doppelganger', 'env');
  const giveOld = (dir: string, text: string) => {
    mkdirSync(path.dirname(old(dir)), { recursive: true });
    writeFileSync(old(dir), text);
  };

  it('are moved out of the project the first time they are read', () => {
    const dir = project();
    giveOld(dir, 'MONGO_URI=mongodb://old\n');
    expect(readEnv(dir)).toEqual({ MONGO_URI: 'mongodb://old' });
    expect(existsSync(old(dir))).toBe(false);
    expect(readFileSync(envFile(dir), 'utf8')).toBe('MONGO_URI=mongodb://old\n');
  });

  it('are moved once: a file put in the project later never replaces the keys kept outside it', () => {
    const dir = project();
    giveOld(dir, 'MONGO_URI=mongodb://old\n');
    readEnv(dir);
    setEnv(dir, 'MONGO_URI', 'mongodb://new');
    giveOld(dir, 'MONGO_URI=mongodb://stale\n');
    expect(readEnv(dir)).toEqual({ MONGO_URI: 'mongodb://new' });
    expect(readFileSync(old(dir), 'utf8')).toBe('MONGO_URI=mongodb://stale\n');
  });
});

describe('the keys file', () => {
  it('is empty before anything is given', () => expect(readEnv(project())).toEqual({}));

  it('saves a value, keeps the others, and replaces one given again', () => {
    const dir = project();
    setEnv(dir, 'MONGO_URI', 'mongodb://localhost/trips');
    setEnv(dir, 'JWT_SECRET', 's3cret');
    setEnv(dir, 'MONGO_URI', 'mongodb://other/trips');
    expect(readEnv(dir)).toEqual({ MONGO_URI: 'mongodb://other/trips', JWT_SECRET: 's3cret' });
  });

  // Windows has no permission bits to read back: there a file is kept from other people by its folder, the person's own.
  it.skipIf(process.platform === 'win32')('is readable only by the person: nobody else on the machine can see a secret', () => {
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

describe('what an adapter is given', () => {
  it('the values for the names it asks for, and no others', () => {
    const dir = project();
    setEnv(dir, 'DATABASE_URL', 'postgres://db');
    setEnv(dir, 'JWT_SECRET', 'b');
    const keys = keysFor(dir);
    expect(keys(['DATABASE_URL'])).toEqual({ DATABASE_URL: 'postgres://db' });
    expect(keys(['DATABASE_URL', 'NEVER_GIVEN'])).toEqual({ DATABASE_URL: 'postgres://db' });
    expect(keys([])).toEqual({});
  });

  it('leaves out a name whose value is empty', () => {
    const dir = project();
    writeFileSync(envFile(dir), 'DATABASE_URL=\nJWT_SECRET=b\n');
    expect(keysFor(dir)(['DATABASE_URL', 'JWT_SECRET'])).toEqual({ JWT_SECRET: 'b' });
  });

  it('reads the keys each time it is asked, so one given later is there', () => {
    const dir = project();
    const keys = keysFor(dir);
    expect(keys(['DATABASE_URL'])).toEqual({});
    setEnv(dir, 'DATABASE_URL', 'postgres://db');
    expect(keys(['DATABASE_URL'])).toEqual({ DATABASE_URL: 'postgres://db' });
  });
});

describe('the file itself', () => {
  it('says which project it is for, at the top', () => {
    const dir = project();
    setEnv(dir, 'A', '1');
    expect(readFileSync(envFile(dir), 'utf8').split('\n')[0]).toBe(`# Keys for ${path.resolve(dir)}, given on this machine. Kept outside the project and the repository.`);
  });
});
