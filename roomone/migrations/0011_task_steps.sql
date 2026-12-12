-- Tasks: why it matters, how long, and where you do it, so a button takes you there.
ALTER TABLE lessons ADD COLUMN why TEXT;
ALTER TABLE lessons ADD COLUMN go TEXT;
ALTER TABLE lessons ADD COLUMN draft TEXT;
ALTER TABLE lessons ADD COLUMN mins INTEGER;
UPDATE lessons SET why = 'Getting up at the same time is the base of everything.', body = 'Say GM in the chat when you get up.
Add one line: what you will do today.', go = 'chat', draft = 'GM. Today I will: ', mins = 2 WHERE title = 'Set your time';
UPDATE lessons SET why = 'People can only help you when they know what you do.', body = 'Fill in: I build ___ for ___.
Post it in the chat.', go = 'chat', draft = 'I build  for ', mins = 5 WHERE title = 'Write your one line';
UPDATE lessons SET why = 'You start fast when you know your first task.', body = 'Add three tasks for tomorrow to your to-do list.
Put the hardest one first.', go = 'todo', draft = '', mins = 5 WHERE title = 'Plan tomorrow tonight';
UPDATE lessons SET why = 'One product keeps you focused.', body = 'Pick one product you would buy yourself.
Fill in the five lines and post them in the chat.', go = 'chat', draft = 'My product: 
For who: 
Problem it solves: 
It costs me: 
My price: ', mins = 15 WHERE title = 'Pick one product';
UPDATE lessons SET why = 'You learn fastest from shops that already sell.', body = 'Find three shops that sell something like your product.
For each one: price, photos, delivery time, reviews.
Post your notes and one thing you will do better.', go = 'chat', draft = 'Shop 1: 
Shop 2: 
Shop 3: 
I will do better: ', mins = 30 WHERE title = 'Study three shops';
UPDATE lessons SET why = 'If nothing is left, you work for free.', body = 'Take your price. Take off product, shipping, fees and ads.
Post what is left. Below zero? Change the price or the product.', go = 'chat', draft = 'Price: 
Product: 
Shipping: 
Fees: 
Ads: 
Left: ', mins = 10 WHERE title = 'Know your margin';
UPDATE lessons SET why = 'One clear page sells more than a full shop.', body = 'Make one page: photo, one line, price, delivery time, returns.
Only write what you can deliver.
Post the link in the chat.', go = 'chat', draft = 'My page: https://', mins = 60 WHERE title = 'Build one page';
UPDATE lessons SET why = 'People buy what they see in use.', body = 'Make three short videos or photos of the product in use.
Post one in the chat.', go = 'photo', draft = 'My content, 1 of 3', mins = 30 WHERE title = 'Make three pieces of content';
UPDATE lessons SET why = 'Their words sell better than yours.', body = 'Ask five possible buyers: what would stop you from buying?
Post their answers in the chat.', go = 'chat', draft = 'What stops them:
1. 
2. 
3. 
4. 
5. ', mins = 30 WHERE title = 'Talk to five people';
UPDATE lessons SET why = 'Numbers tell you what to do next.', body = 'Count the last 7 days: visits, add to carts, orders, spend.
Post the numbers and your choice: keep going, change one thing, or stop.', go = 'chat', draft = 'Visits: 
Add to cart: 
Orders: 
Spent: 
My choice: ', mins = 15 WHERE title = 'Count and decide';
