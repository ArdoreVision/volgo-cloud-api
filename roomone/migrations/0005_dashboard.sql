-- The personal dashboard: one row per member per day, a task list and a money log.
-- All of it is private to the member.
CREATE TABLE daily (
  member INTEGER NOT NULL,
  date TEXT NOT NULL,
  up INTEGER NOT NULL DEFAULT 0,
  did TEXT,
  num REAL,
  sleep REAL,
  sport_min INTEGER,
  sport_what TEXT,
  work_h REAL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (member, date)
);
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member INTEGER NOT NULL,
  text TEXT NOT NULL,
  made TEXT NOT NULL,
  done TEXT,
  ts INTEGER NOT NULL
);
CREATE INDEX tasks_member ON tasks(member, done);
CREATE TABLE money (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member INTEGER NOT NULL,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  cents INTEGER NOT NULL,
  note TEXT,
  ts INTEGER NOT NULL
);
CREATE INDEX money_member ON money(member, date);
