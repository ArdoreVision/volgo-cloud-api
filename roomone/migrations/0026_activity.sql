-- What happened for you: a timeline per member, and posts that can be closed or edited.
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, member INTEGER NOT NULL, kind TEXT NOT NULL, actor INTEGER, text TEXT NOT NULL, link TEXT, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS activity_member ON activity (member, id);
ALTER TABLE members ADD COLUMN act_seen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN closed INTEGER;
ALTER TABLE messages ADD COLUMN edited INTEGER;
