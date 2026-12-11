-- Training: lessons the owner writes, and which member finished which lesson.
CREATE TABLE lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  ts INTEGER NOT NULL
);
CREATE TABLE lesson_done (
  member INTEGER NOT NULL,
  lesson INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  PRIMARY KEY (member, lesson)
);
