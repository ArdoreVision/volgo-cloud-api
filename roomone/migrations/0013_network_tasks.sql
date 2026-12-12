-- More tasks for everyone: goals, money today, and using the network. Tasks get an order.
ALTER TABLE lessons ADD COLUMN pos INTEGER;
INSERT INTO lessons (topic, title, body, why, go, draft, mins, pos, ts) VALUES
('General', 'Set your goals', 'Write your goal for this week, as one number.
Write your goal for today: one thing that brings money closer.', 'A clear goal tells you what to do today.', 'chat', 'My goal this week: 
My goal today: ', 5, 10, 0),
('General', 'Make money today', 'Pick one thing you can sell or do today, for a fair price.
Ask three people if they want it.
Post what you offered and who said yes.', 'Do not wait for the perfect plan. Sell something today.', 'chat', 'Today I offer: 
Price: 
I asked: 
Who said yes: ', 60, 30, 0),
('General', 'Check your network', 'Look at People for you on your dashboard.
Accept three cards of people who can help you.', 'The people in this room can fix things for you.', 'people', '', 5, 40, 0),
('General', 'Hand out one job', 'Pick one thing you are stuck on or have no time for.
Post it as a #Job: what, by when, and what you give back.', 'Stop waiting. Make work, and let people fix it for you.', 'chat', '#Job
What I need: 
By when: 
What I give back: ', 10, 50, 0),
('General', 'Fix something for someone', 'Find one #Question or #Job in the chat.
Answer it or do it, and post what you did.', 'Help others, and they help you back.', 'help', 'I can help with this: ', 20, 70, 0);
UPDATE lessons SET pos = 20 WHERE topic = 'General' AND title = 'Set your time';
UPDATE lessons SET pos = 60 WHERE topic = 'General' AND title = 'Write your one line';
UPDATE lessons SET pos = 80 WHERE topic = 'General' AND title = 'Plan tomorrow tonight';
-- Door tasks sit between the general ones, so the first door task comes early.
UPDATE lessons SET pos = (SELECT 25 + 20 * COUNT(*) FROM lessons l2 WHERE l2.topic = lessons.topic AND l2.id < lessons.id) WHERE topic != 'General' AND pos IS NULL;
