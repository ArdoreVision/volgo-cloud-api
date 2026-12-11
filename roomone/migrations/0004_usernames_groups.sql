-- Usernames, and groups that are open or invite-only.
ALTER TABLE members ADD COLUMN username TEXT;
CREATE UNIQUE INDEX members_username ON members(username);
ALTER TABLE teams ADD COLUMN about TEXT;
ALTER TABLE teams ADD COLUMN open INTEGER NOT NULL DEFAULT 1;
CREATE TABLE team_invites (
  team INTEGER NOT NULL,
  member INTEGER NOT NULL,
  by_member INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (team, member)
);
