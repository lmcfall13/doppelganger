import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { login } from '../src/services/authService';
import { createSqliteStore } from '../src/store/sqliteStore';
import { unitTest } from './spec';

// Makes a database the way the app did before passwords existed (users with no
// password_hash column, and a user "test"), opens it with today's store, and logs
// in as "test" with each password in turn. Returns whether each login worked.
function loginsOnOldDatabase(passwords: string[]): boolean[] {
  const file = join(mkdtempSync(join(tmpdir(), 'todo-migrate-')), 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec('CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE)');
  old.exec("INSERT INTO users (id, username) VALUES ('old-id', 'test')");
  old.close();

  const store = createSqliteStore(file);
  return passwords.map((password) => login(store, 'test', password)?.token === 'old-id');
}

unitTest({
  id: 'T004',
  name: 'An old database gets a password column; the first login sets the password',
  call: loginsOnOldDatabase,
  input: [['testtest', 'wrong-password', 'testtest']],
  expect: [true, false, true],
});
