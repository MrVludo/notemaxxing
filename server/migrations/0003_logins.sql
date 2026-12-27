-- People Google has confirmed but who are not in yet: a new account still has to give the password,
-- and the Android app comes for its session with a code.
CREATE TABLE logins (
  google_id TEXT PRIMARY KEY,
  -- SHA-256 of the cookie or the code.
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  -- SHA-256 of a secret that only the app that started the sign-in knows.
  challenge TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
