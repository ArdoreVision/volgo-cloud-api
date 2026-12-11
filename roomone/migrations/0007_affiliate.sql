-- Affiliate: who brought whom, the commission on each payment, and what the owner paid out.
ALTER TABLE members ADD COLUMN referred_by INTEGER;
CREATE INDEX members_referred_by ON members(referred_by);
CREATE TABLE referral_payments (
  invoice TEXT PRIMARY KEY,
  member INTEGER NOT NULL,
  referrer INTEGER NOT NULL,
  cents INTEGER NOT NULL,
  commission INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX referral_payments_referrer ON referral_payments(referrer);
CREATE TABLE payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer INTEGER NOT NULL,
  cents INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
