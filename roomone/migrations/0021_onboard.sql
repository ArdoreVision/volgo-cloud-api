-- Nobody enters the platform before the members know who they are: a few questions first.
ALTER TABLE members ADD COLUMN onboarded INTEGER NOT NULL DEFAULT 0;
