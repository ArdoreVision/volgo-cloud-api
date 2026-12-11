# Room One

The Room One website and members' platform: landing page, accounts, payment through Stripe and the platform itself (Big30, the board, rooms, teams, direct messages, owner tools).

- One Cloudflare Worker (`src/worker.js`) with a D1 database (`migrations/`) and static files (`public/`).
- Goes live through GitHub Actions (`.github/workflows/roomone.yml`) on every change in this folder.
- Uses the `STRIPE_SECRET_KEY` and `RESEND_API_KEY` secrets of this repository.
- Owner accounts are the emails in `ADMIN_EMAILS` in `wrangler.jsonc`. An owner account works only after its email is confirmed.

Local test: `npm install`, `npx wrangler d1 migrations apply roomone-db --local`, `npx wrangler dev --local --var DEV:1`.
