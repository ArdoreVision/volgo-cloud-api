-- Room One: members, sessions, the thirty-day log, rooms, teams.
CREATE TABLE members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pass TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0,
  free INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  verified INTEGER NOT NULL DEFAULT 0,
  path TEXT,
  start TEXT,
  stripe_customer TEXT,
  stripe_sub TEXT,
  sub_status TEXT,
  sub_checked INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  member INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_member ON sessions(member);
CREATE TABLE tokens (
  token TEXT PRIMARY KEY,
  member INTEGER NOT NULL,
  kind TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE attempts (
  email TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX attempts_email ON attempts(email, ts);
CREATE TABLE logs (
  member INTEGER NOT NULL,
  day INTEGER NOT NULL,
  did TEXT NOT NULL,
  num REAL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (member, day)
);
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT NOT NULL,
  member INTEGER NOT NULL,
  text TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX messages_room ON messages(room, id);
CREATE TABLE teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  owner INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE TABLE team_members (
  team INTEGER NOT NULL,
  member INTEGER NOT NULL,
  PRIMARY KEY (team, member)
);
