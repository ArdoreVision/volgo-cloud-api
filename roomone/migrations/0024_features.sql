-- Available for work, deals between two members, blocking and reports, and a goal per team.
ALTER TABLE members ADD COLUMN open_work INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS deals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT NOT NULL,
  maker INTEGER NOT NULL,
  client INTEGER NOT NULL,
  worker INTEGER NOT NULL,
  title TEXT NOT NULL,
  cents INTEGER NOT NULL DEFAULT 0,
  due TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  msg INTEGER,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS deals_room ON deals (room, id);
CREATE INDEX IF NOT EXISTS deals_client ON deals (client, status);
CREATE INDEX IF NOT EXISTS deals_worker ON deals (worker, status);
CREATE TABLE IF NOT EXISTS blocks (blocker INTEGER NOT NULL, blocked INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (blocker, blocked));
CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks (blocked);
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter INTEGER NOT NULL, member INTEGER NOT NULL, message INTEGER, why TEXT, ts INTEGER NOT NULL);
ALTER TABLE teams ADD COLUMN goal TEXT;
ALTER TABLE teams ADD COLUMN goal_due TEXT;
ALTER TABLE teams ADD COLUMN goal_pct INTEGER NOT NULL DEFAULT 0;
