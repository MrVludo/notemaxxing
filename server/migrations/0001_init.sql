-- One log of changes per user. The app keeps the real data model; the server only stores rows as JSON.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  -- Number of the last change. Every written row gets the next one.
  seq INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

CREATE TABLE sessions (
  -- SHA-256 of the cookie, so that a leaked database does not let anyone in.
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE rows (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  tbl TEXT NOT NULL CHECK (tbl IN ('courses', 'events', 'notes', 'calendars', 'bodies')),
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (user_id, tbl, id)
) WITHOUT ROWID;

CREATE INDEX rows_by_seq ON rows (user_id, seq);
