-- Cash out: a member asks for their affiliate money; the owner pays it to their bank and records it.
ALTER TABLE members ADD COLUMN payout_name TEXT;
ALTER TABLE members ADD COLUMN payout_iban TEXT;
CREATE TABLE IF NOT EXISTS cashouts (id INTEGER PRIMARY KEY AUTOINCREMENT, member INTEGER NOT NULL, cents INTEGER NOT NULL, iban TEXT NOT NULL, name TEXT NOT NULL, ts INTEGER NOT NULL, paid INTEGER);
CREATE INDEX IF NOT EXISTS cashouts_member ON cashouts (member, id);
