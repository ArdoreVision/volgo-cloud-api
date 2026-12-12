-- Room One opens on day one: every member is in Room One. The Big 30 stays as a challenge.
UPDATE members SET level = 1 WHERE level = 0;
