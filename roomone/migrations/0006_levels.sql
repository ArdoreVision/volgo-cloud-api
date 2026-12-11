-- Three levels: 0 the thirty days, 1 Room One, 2 Restricted. GM in the chat marks the day's start.
ALTER TABLE daily ADD COLUMN gm TEXT;
UPDATE members SET level = 2 WHERE level >= 1;
UPDATE messages SET room = 'start' WHERE room = 'path';
UPDATE lessons SET topic = 'General' WHERE topic NOT IN ('General', 'Ecom');
INSERT INTO lessons (topic, title, body, ts) VALUES
('General', 'Set your time', 'Pick the time you get up. Say GM in the start chat at that time, every day.

Today: say GM. Then write one line about what you will do today.', 0),
('General', 'Write your one line', 'Write in one line what you are building and for whom.

Post it in the start chat. Ask one person what is unclear, and fix the line.', 0),
('General', 'Plan tomorrow tonight', 'Before you sleep, write three tasks for tomorrow on your dashboard.

Tomorrow: do the hardest one first. Tick it off. Post it in the chat.', 0),
('Ecom', 'Pick one product', 'Pick one product you would buy yourself.

Write down who it is for, what problem it solves, what it costs you and what you will ask for it. Post it in the chat.', 0),
('Ecom', 'Study three shops', 'Find three shops that sell something like your product.

For each one, note the price, the photos, the delivery time and the reviews. Then write what you will do better. Post your notes.', 0),
('Ecom', 'Know your margin', 'Take your price. Take off the product cost, shipping, the payment fee and what you plan to spend on ads.

Write the number that is left. If it is below zero, change the price or change the product.', 0),
('Ecom', 'Build one page', 'One product, one page.

Put on it: a clear photo, one line that says what it does, the price, what you get, the delivery time and how to send it back. Write only what you can deliver. Post the link.', 0),
('Ecom', 'Make three pieces of content', 'Make three short videos or photos that show the product in use.

Post one a day for three days. Note the views and the clicks. Post the numbers in the chat.', 0),
('Ecom', 'Talk to five people', 'Find five people who fit your buyer. Ask what would stop them from buying.

Write down their words, not yours. Change your page so it answers them.', 0),
('Ecom', 'Count and decide', 'After seven days, count: visits, add to carts, orders and what you spent.

Post the numbers in the chat. Then decide: keep going, change one thing, or stop and pick again. Say why.', 0);
