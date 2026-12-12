-- Room One is paid from now on. Everyone who joined while it was free was promised a free account for good: they keep it.
UPDATE members SET free = 1 WHERE free = 0 OR free IS NULL;
