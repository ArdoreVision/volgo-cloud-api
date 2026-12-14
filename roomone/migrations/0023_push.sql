-- Push notifications: the devices that asked for them, what each member wants, and the notes waiting to be shown.
CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, member INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS push_subs_member ON push_subs (member);
CREATE TABLE IF NOT EXISTS push_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, member INTEGER NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, tag TEXT, ts INTEGER NOT NULL, shown INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS push_notes_member ON push_notes (member, shown);
CREATE TABLE IF NOT EXISTS app_keys (name TEXT PRIMARY KEY, value TEXT NOT NULL);
ALTER TABLE members ADD COLUMN push_dm INTEGER NOT NULL DEFAULT 1;
ALTER TABLE members ADD COLUMN push_jobs INTEGER NOT NULL DEFAULT 1;
ALTER TABLE members ADD COLUMN push_team INTEGER NOT NULL DEFAULT 1;
