-- Mail when you are away: when you were last in the app, whether you want the mails, and which mails went out.
ALTER TABLE members ADD COLUMN active_at INTEGER;
ALTER TABLE members ADD COLUMN notify INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS mail_log (member INTEGER NOT NULL, kind TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (member, kind));
