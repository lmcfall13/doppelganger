-- The toy app's whole database. Run on every start, so it only creates what is missing.

CREATE TABLE IF NOT EXISTS users (
  id       TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  -- "salt:hash" in hex, from scrypt. Never sent to the client.
  password_hash TEXT NOT NULL,
  -- A link to the profile picture, or NULL for none.
  avatar_url    TEXT
);

CREATE TABLE IF NOT EXISTS todos (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL REFERENCES users(id),
  title      TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  -- When it was last marked done; NULL while it is open.
  completed_at TEXT
);

-- One row per direction: (a, b) means b shows on a's friends card.
CREATE TABLE IF NOT EXISTS friendships (
  user_id   TEXT NOT NULL REFERENCES users(id),
  friend_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (user_id, friend_id)
);
