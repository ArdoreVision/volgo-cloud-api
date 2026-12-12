-- My work: your own goals and tasks, routines, done or not done, and people who help with a task.
ALTER TABLE tasks ADD COLUMN goal INTEGER;
ALTER TABLE tasks ADD COLUMN due TEXT;
ALTER TABLE tasks ADD COLUMN repeat TEXT;
ALTER TABLE tasks ADD COLUMN link TEXT;
ALTER TABLE tasks ADD COLUMN photo INTEGER;
ALTER TABLE tasks ADD COLUMN spots INTEGER;
ALTER TABLE tasks ADD COLUMN price INTEGER;
ALTER TABLE tasks ADD COLUMN result INTEGER;
UPDATE tasks SET due = made WHERE due IS NULL;
UPDATE tasks SET result = 1 WHERE done IS NOT NULL;
CREATE TABLE goals (
  id INTEGER PRIMARY KEY,
  member INTEGER NOT NULL,
  title TEXT NOT NULL,
  period TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  ts INTEGER NOT NULL
);
CREATE INDEX goals_member ON goals(member);
CREATE TABLE task_checks (
  task INTEGER NOT NULL,
  date TEXT NOT NULL,
  ok INTEGER NOT NULL,
  PRIMARY KEY (task, date)
);
CREATE TABLE task_people (
  task INTEGER NOT NULL,
  member INTEGER NOT NULL,
  status TEXT NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (task, member)
);
CREATE INDEX task_people_member ON task_people(member);
