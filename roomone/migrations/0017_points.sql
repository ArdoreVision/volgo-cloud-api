-- Points and levels: earned by doing tasks, GM on time, active days, chatting, helping, followers and people who join through you.
CREATE TABLE member_days (
  member INTEGER NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (member, date)
);
ALTER TABLE members ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
