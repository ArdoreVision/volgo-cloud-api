-- Doors: the first choice on the tasks page. Each door has its own short tasks.
ALTER TABLE members ADD COLUMN door TEXT;
INSERT INTO lessons (topic, title, body, why, go, draft, mins, ts) VALUES
('Brand', 'Pick your brand idea', 'Write who it is for and what feeling your brand gives them.
Pick one first product.', 'A brand starts with one clear person you make it for.', 'chat', 'My brand is for: 
The feeling: 
First product: ', 10, 0),
('Brand', 'Name and look, for free', 'Pick a name and check it is free on Instagram.
Make a logo and two colors in Canva (free).
Post it in the chat.', 'A simple look you can make today beats a perfect one next month.', 'photo', 'My brand name and look', 30, 0),
('Brand', 'Make three posts', 'Make three posts that show your product or your idea.
Post one in the chat.', 'People follow a brand before they buy from it.', 'photo', 'Post 1 of 3', 30, 0),
('Brand', 'Sell the first three', 'Offer it to people you know, or take pre-orders.
Post how many you sold and what they said.', 'Three real buyers tell you more than a hundred likes.', 'chat', 'Sold: 
What they said: ', 60, 0),
('Brand', 'Count and decide', 'Count what you sold, what it cost and what people asked.
Post it and your choice: keep going, change one thing, or stop.', 'Numbers tell you what to do next.', 'chat', 'Sold: 
Cost: 
My choice: ', 15, 0),
('Cold calling', 'Make a list of 20 businesses', 'Pick one kind of business near you, like garages or salons.
Write down 20 with their phone number. Google Maps is free.
Post your niche and the count.', 'A list is the start of every call.', 'chat', 'My niche: 
On my list: ', 20, 0),
('Cold calling', 'Write your opener', 'Fill in the opener in the chat box.
Say it out loud three times.', 'The first 20 seconds decide if they listen.', 'chat', 'Hi, this is . I help  get . Do you have one minute?', 10, 0),
('Cold calling', 'Find who pays you per appointment', 'Ask a local business, or an agency, if you can book appointments for them.
Agree on a price per appointment, in writing.
Post who said yes.', 'You earn by booking meetings for a business or agency.', 'chat', 'I asked: 
Who said yes: 
Price per appointment: ', 30, 0),
('Cold calling', 'Make 30 calls', 'Call your list.
Post the numbers.', 'Calls are the work. Count them.', 'chat', 'Calls: 
Talks: 
Appointments: ', 120, 0),
('Cold calling', 'Get paid for your first appointment', 'Send what you booked and your invoice or payment link.
Post when you are paid.', 'Get paid as agreed, then do it again.', 'chat', 'Booked: 
Paid: ', 15, 0),
('Closing', 'Learn the five steps of a sales call', 'Opening, questions, the problem, your offer, the close.
Write each step in your own words in the chat.', 'Every good call follows the same steps.', 'chat', '1. Opening: 
2. Questions: 
3. Problem: 
4. Offer: 
5. Close: ', 15, 0),
('Closing', 'Find an offer to close for', 'Find a coach, agency or service that pays commission per sale. Ask in the chat too.
Agree on the commission in writing.', 'You earn a share of each sale you close.', 'chat', 'I want to close for: 
Commission: ', 30, 0),
('Closing', 'Practice three calls', 'Practice with someone from the chat: one plays the buyer.
Ask for one thing to do better.', 'Practice is free. Lost calls are not.', 'chat', 'Practiced with: 
To do better: ', 30, 0),
('Closing', 'Get your first calls', 'Ask the owner for leads, or book calls yourself.
Post how many calls you have this week.', 'No calls, no closes.', 'chat', 'Calls booked: ', 20, 0),
('Closing', 'Close and get paid', 'Do your calls. Count them.
Post the numbers and when you are paid.', 'Your first commission proves it works.', 'chat', 'Calls: 
Closed: 
Commission: ', 60, 0),
('Freelance', 'Pick one skill to sell', 'Pick one: design, video editing, writing, or social media.
Write who you will sell it to.', 'One clear skill is easier to sell than five.', 'chat', 'My skill: 
For who: ', 5, 0),
('Freelance', 'Make three examples', 'Make three examples with free tools like Canva or CapCut.
Post one in the chat.', 'Examples sell, not promises.', 'photo', 'Example 1 of 3', 60, 0),
('Freelance', 'Set one simple price', 'Pick one thing you deliver and one price.
Post it in the chat.', 'One fixed price for one thing is easy to say yes to.', 'chat', 'I deliver: 
My price: ', 5, 0),
('Freelance', 'Ask ten businesses', 'Send ten small businesses a short message with one example.
Post who answered.', 'Ten real messages bring your first answer.', 'chat', 'Sent to: 
Answered: ', 45, 0),
('Freelance', 'Deliver and get paid', 'Agree on price and deadline first, in writing.
Deliver, send your invoice, ask for a review.', 'Your first paid job is your best example.', 'chat', 'Client: 
Paid: ', 30, 0),
('Developer', 'Pick one kind of site', 'Pick one: a one-page site for local businesses, like salons or garages.
Post your choice.', 'One kind of site for one kind of business is easy to sell.', 'chat', 'I build: 
For: ', 5, 0),
('Developer', 'Build one demo', 'Build one demo page with free tools.
Post the link.', 'A demo shows what you can do in seconds.', 'chat', 'My demo: https://', 120, 0),
('Developer', 'Find ten businesses without a good site', 'Look on Google Maps for businesses with no site or an old one.
Post how many you found.', 'They need you most.', 'chat', 'Found: 
Kind of business: ', 30, 0),
('Developer', 'Show your demo', 'Send them your demo and one clear price.
Post who answered.', 'Seeing it makes the choice easy.', 'chat', 'Sent to: 
Answered: ', 45, 0),
('Developer', 'Deliver and get paid', 'Agree on price, deadline and 50% up front, in writing.
Deliver and get the rest paid.', 'Half up front keeps it safe for you.', 'chat', 'Client: 
Paid: ', 30, 0),
('Crypto', 'Learn to stay safe', 'Never share your seed phrase or keys. Never pay to get a job.
Write three things you learned about scams.', 'In crypto, most losses come from scams.', 'chat', 'Three things I learned: 
1. 
2. 
3. ', 20, 0),
('Crypto', 'Pick a role', 'Pick one: community moderator, content writer, designer or researcher.
Post your choice.', 'Crypto projects pay for work, like any company.', 'chat', 'My role: ', 5, 0),
('Crypto', 'Make one example', 'Make one thread, graphic or short summary about a project.
Post it in the chat.', 'An example shows you can do the work.', 'photo', 'My example', 45, 0),
('Crypto', 'Apply to ten projects', 'Use the project''s own site or known job boards. Never pay, never share keys.
Post where you applied.', 'Ten applications bring your first answer.', 'chat', 'Applied to: ', 45, 0),
('Crypto', 'Get paid for your first job', 'Agree on the amount and how you are paid, in writing.
Paid in coins? Know that coins can lose value.
Post when you are paid.', 'Agree on pay before you start.', 'chat', 'Job: 
Paid: ', 30, 0);
