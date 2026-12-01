import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { accuracyReport, countApp } from '../src/importReport';
import { linkFolder } from './helpers/links';

const cleanup: string[] = [];
afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});
function project(files: Record<string, string>) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dg-count-'));
  cleanup.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

describe('counting what the app has, from its code', () => {
  it('counts routes outside tests, however the router is named', () => {
    const dir = project({
      'server/src/app.ts': "app.get('/ping', h);\napp.post(\"/todos\", h);\nrouter.delete('/:id', h);\ntodoRouter.put(`/x`, h);\nmap.get(key);\ncache.get('/not-a-route-on-a-router');\n",
      'server/src/__tests__/a.test.ts': "app.get('/in-a-test', h);\n",
    });
    expect(countApp(dir).routes).toBe(4);
  });

  it('counts tests in test files, with .only and .skip, and an it.each once', () => {
    const dir = project({
      'a/__tests__/x.test.ts': "it('a', () => {});\ntest('b', () => {});\nit.only('c', () => {});\nit.skip('d', () => {});\nit.each([1, 2, 3])('e', () => {});\ndescribe('not a test', () => {});\n",
      'a/src/not-a-test.ts': "it('looks like one', () => {});\n",
    });
    expect(countApp(dir).tests).toBe(5);
  });

  it('counts handler props in components, leaving out typing and scrolling', () => {
    const dir = project({
      'client/Card.tsx': '<Button onPress={go} /><Row onClick={x} onChangeText={t} onScroll={s} onBlur={b} /><Input onValueChange={v} />',
      'client/util.ts': 'const onPress={ not: jsx }',
      'client/__tests__/Card.test.tsx': '<Button onPress={go} />',
    });
    expect(countApp(dir).actions).toBe(3);
  });

  it('counts MongoDB models and Prisma models as tables too, so an app that is not SQL is not counted as having none', () => {
    const dir = project({
      'server/src/models/Trip.ts': "export default mongoose.model('Trip', schema);\n",
      'server/src/models/User.ts': "export default mongoose.model<IUser>('User', schema);\nconst x = db.model('not mongoose');\n",
      'server/src/models/Other.ts': "export default Mongoose.model('Capitalised is another thing');\n",
      'server/__tests__/m.test.ts': "mongoose.model('InATest', s);\n",
      'prisma/schema.prisma': 'model Post {\n  id Int @id\n}\nmodel Author {\n  id Int @id\n}\nenum Role { A }\n',
    });
    expect(countApp(dir).tables).toBe(4);
  });

  it('counts CREATE TABLE in sql files', () => {
    const dir = project({ 'migrations/1.sql': 'CREATE TABLE a (id int);\ncreate table if not exists b (id int);\nALTER TABLE a ADD c int;', 'migrations/2.sql': 'CREATE TABLE c (id int);' });
    expect(countApp(dir).tables).toBe(3);
  });

  it('skips installed packages, build output, and links', () => {
    const dir = project({ 'node_modules/x/a.ts': "app.get('/x', h);", 'dist/a.js': "app.get('/x', h);", 'src/a.ts': "app.get('/x', h);" });
    linkFolder(path.join(dir, 'src'), path.join(dir, 'loop'));
    expect(countApp(dir).routes).toBe(1);
  });
});

describe('the accuracy table', () => {
  const dir = () => project({ 'server/a.ts': "app.get('/a', h);\napp.get('/b', h);\napp.get('/c', h);\napp.get('/d', h);", 'server/__tests__/t.test.ts': "it('x', () => {});\nit('y', () => {});" });
  const ok = (type: string) => ({ type, status: 'ok' });

  it('sets what each adapter found beside what the app has, with how it was counted', () => {
    const rows = accuracyReport(dir(), { routes: 3, tests: 2, statuses: [ok('routes'), ok('tests')] });
    expect(rows.find((row) => row.what === 'routes')).toMatchObject({ appHas: 4, found: 3, percent: 75, adapter: { type: 'routes', status: 'ok' } });
    expect(rows.find((row) => row.what === 'routes')!.method).toContain('.get');
    expect(rows.find((row) => row.what === 'tests')).toMatchObject({ appHas: 2, found: 2, percent: 100 });
  });

  it('says what an adapter that is not working said, and has no number for it', () => {
    const rows = accuracyReport(dir(), { statuses: [{ type: 'routes', status: 'unavailable', reason: 'routes are built from a variable' }, ok('tests')] });
    expect(rows.find((row) => row.what === 'routes')).toMatchObject({ appHas: 4, found: null, percent: null, adapter: { status: 'unavailable', reason: 'routes are built from a variable' } });
  });

  it('leaves out a kind the app has none of and no adapter for, and keeps one that has an adapter', () => {
    const rows = accuracyReport(dir(), { statuses: [ok('routes'), ok('tests'), ok('database-schema')], tables: 0 });
    expect(rows.map((row) => row.what).sort()).toEqual(['routes', 'tables', 'tests']);
    expect(rows.find((row) => row.what === 'tables')).toMatchObject({ appHas: 0, found: 0, percent: null });
  });

  it('can pass 100, since the counts are approximate', () => {
    expect(accuracyReport(dir(), { routes: 6, statuses: [ok('routes')] }).find((row) => row.what === 'routes')!.percent).toBe(150);
  });
});
