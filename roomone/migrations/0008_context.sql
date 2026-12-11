-- Context on every member (what they build, look for and can help with) and a label on messages.
ALTER TABLE members ADD COLUMN builds TEXT;
ALTER TABLE members ADD COLUMN seeking TEXT;
ALTER TABLE members ADD COLUMN offering TEXT;
ALTER TABLE messages ADD COLUMN tag TEXT;
