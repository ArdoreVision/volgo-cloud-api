-- Photos in chats. The picture is stored next to the message that carries it.
CREATE TABLE photos (
  id INTEGER PRIMARY KEY,
  room TEXT NOT NULL,
  member INTEGER NOT NULL,
  mime TEXT NOT NULL,
  w INTEGER,
  h INTEGER,
  data BLOB NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX photos_room ON photos(room);
CREATE INDEX photos_member ON photos(member, ts);
ALTER TABLE messages ADD COLUMN photo INTEGER;
