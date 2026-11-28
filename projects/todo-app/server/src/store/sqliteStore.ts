import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type { Todo, User } from '@todo/shared';
import type { Store } from './store';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

// Each method runs one literal SQL statement, so the graph extractor can read
// which table a method touches straight from the code
// (vault/Decisions/0011 The toy app stores data in SQLite.md).
// Pass ':memory:' for a database that disappears with the process, as the tests do.
export function createSqliteStore(file: string): Store {
  const db = new DatabaseSync(file);
  db.exec(schema);
  migrate(db);

  return {
    findUserByUsername: (username) =>
      db.prepare('SELECT id, username FROM users WHERE username = ?').get(username) as User | undefined,
    findUserById: (id) =>
      db.prepare('SELECT id, username FROM users WHERE id = ?').get(id) as User | undefined,
    findPasswordHash: (userId) => {
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
      return row ? String(row.password_hash) : undefined;
    },
    insertUser: (user, passwordHash) => {
      db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run(
        user.id,
        user.username,
        passwordHash,
      );
    },
    setPasswordHash: (userId, passwordHash) => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
    },
    listTodosByOwner: (ownerId) =>
      db.prepare('SELECT * FROM todos WHERE owner_id = ? ORDER BY rowid').all(ownerId).map((row) => toTodo(row)),
    findTodo: (id) => {
      const row = db.prepare('SELECT * FROM todos WHERE id = ?').get(id);
      return row && toTodo(row);
    },
    insertTodo: (todo) => {
      db.prepare('INSERT INTO todos (id, owner_id, title, done, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        todo.id,
        todo.ownerId,
        todo.title,
        todo.done ? 1 : 0,
        todo.createdAt,
        todo.completedAt,
      );
    },
    updateTodo: (todo) => {
      db.prepare('UPDATE todos SET title = ?, done = ?, completed_at = ? WHERE id = ?').run(
        todo.title,
        todo.done ? 1 : 0,
        todo.completedAt,
        todo.id,
      );
    },
    removeTodo: (id) => {
      db.prepare('DELETE FROM todos WHERE id = ?').run(id);
    },
    listFriends: (userId) =>
      db
        .prepare(
          'SELECT users.id, users.username, users.avatar_url FROM friendships JOIN users ON users.id = friendships.friend_id WHERE friendships.user_id = ? ORDER BY users.username',
        )
        .all(userId)
        .map((row) => ({
          id: String(row.id),
          username: String(row.username),
          avatarUrl: row.avatar_url == null ? null : String(row.avatar_url),
        })),
    listCompletionsByOwner: (ownerId) =>
      db
        .prepare('SELECT completed_at FROM todos WHERE owner_id = ? AND done = 1 AND completed_at IS NOT NULL')
        .all(ownerId)
        .map((row) => String(row.completed_at)),
    findProfileById: (id) => {
      const row = db.prepare('SELECT id, username, avatar_url FROM users WHERE id = ?').get(id);
      return row && {
        id: String(row.id),
        username: String(row.username),
        avatarUrl: row.avatar_url == null ? null : String(row.avatar_url),
      };
    },
    areFriends: (userId, friendId) =>
      db.prepare('SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?').get(userId, friendId) !== undefined,
    insertFriendship: (userId, friendId) => {
      db.prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id) VALUES (?, ?)').run(userId, friendId);
    },
    listCompletedTodosByOwner: (ownerId) =>
      db
        .prepare(
          'SELECT id, title, completed_at FROM todos WHERE owner_id = ? AND done = 1 AND completed_at IS NOT NULL ORDER BY completed_at DESC',
        )
        .all(ownerId)
        .map((row) => ({ id: String(row.id), title: String(row.title), completedAt: String(row.completed_at) })),
    findUserByUsernameNoCase: (username) =>
      db.prepare('SELECT id, username FROM users WHERE username = ? COLLATE NOCASE').get(username) as User | undefined,
    setUsername: (userId, username) => {
      db.prepare('UPDATE users SET username = ? WHERE id = ?').run(username, userId);
    },
  };
}

// schema.sql only creates tables that are missing, so a database made before
// passwords existed keeps a users table without password_hash. Add the column;
// those users get '' (no password yet) and set one on their next login.
function migrate(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(users)').all();
  if (!columns.some((column) => column.name === 'password_hash')) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''");
  }
  // Made before friends' streaks: no profile pictures, and no completion times.
  if (!columns.some((column) => column.name === 'avatar_url')) {
    db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT');
  }
  const todoColumns = db.prepare('PRAGMA table_info(todos)').all();
  if (!todoColumns.some((column) => column.name === 'completed_at')) {
    db.exec('ALTER TABLE todos ADD COLUMN completed_at TEXT');
  }
}

// A todos row comes back with snake_case columns and done as 0 or 1.
function toTodo(row: Record<string, SQLOutputValue>): Todo {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    title: String(row.title),
    done: row.done === 1,
    createdAt: String(row.created_at),
    completedAt: row.completed_at == null ? null : String(row.completed_at),
  };
}
