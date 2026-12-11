-- Profiles: photo, bio, skills, socials, work to show, private or public, and following.
ALTER TABLE members ADD COLUMN bio TEXT;
ALTER TABLE members ADD COLUMN skills TEXT;
ALTER TABLE members ADD COLUMN socials TEXT;
ALTER TABLE members ADD COLUMN avatar INTEGER;
ALTER TABLE members ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
CREATE TABLE work (
  id INTEGER PRIMARY KEY,
  member INTEGER NOT NULL,
  title TEXT NOT NULL,
  link TEXT,
  about TEXT,
  photo INTEGER,
  ts INTEGER NOT NULL
);
CREATE INDEX work_member ON work(member, id);
CREATE TABLE follows (
  follower INTEGER NOT NULL,
  followed INTEGER NOT NULL,
  ok INTEGER NOT NULL DEFAULT 1,
  ts INTEGER NOT NULL,
  PRIMARY KEY (follower, followed)
);
CREATE INDEX follows_followed ON follows(followed, ok);
