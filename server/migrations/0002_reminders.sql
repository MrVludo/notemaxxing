-- Default reminder times, as JSON. The device that changed them last wins.
ALTER TABLE users ADD COLUMN reminders TEXT;

-- What to send and when. The app works it out, because only a device knows its time zone.
CREATE TABLE reminders (
  at INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (at, user_id, event_id)
) WITHOUT ROWID;

-- Browsers that agreed to get notifications. Signing out removes the browser too.
CREATE TABLE devices (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session TEXT NOT NULL REFERENCES sessions (token_hash) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL
) WITHOUT ROWID;

-- The key pair that proves to push services who is sending. Made by the server on first use.
CREATE TABLE push_key (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public TEXT NOT NULL,
  private TEXT NOT NULL
);
