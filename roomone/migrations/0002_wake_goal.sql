-- The first questions (wake-up time, goal) and the daily "up on time" mark.
ALTER TABLE members ADD COLUMN wake TEXT;
ALTER TABLE members ADD COLUMN goal TEXT;
ALTER TABLE logs ADD COLUMN up INTEGER NOT NULL DEFAULT 0;
