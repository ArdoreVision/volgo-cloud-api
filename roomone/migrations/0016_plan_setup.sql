-- After picking a system: your plan (a few answers), then your daily routine with times. GM is the first task.
ALTER TABLE members ADD COLUMN plan TEXT;
ALTER TABLE members ADD COLUMN setup INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN at TEXT;
ALTER TABLE tasks ADD COLUMN kind TEXT;
