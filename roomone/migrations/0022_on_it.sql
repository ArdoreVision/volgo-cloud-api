-- "I'm on it": who jumped on a post that needs doing, and how fast.
CREATE TABLE IF NOT EXISTS on_it (message INTEGER NOT NULL, member INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (message, member));
CREATE INDEX IF NOT EXISTS on_it_message ON on_it (message);
