# Demo video script (about 2 minutes 40 seconds; the form allows up to 3 minutes)

Record your screen with narration. Say only what you see. The app shows a **"Demo — sample data" banner**; leave it in frame, because it is honest and the organisations are samples.

## Setup (before recording)
1. Keep these running (they are started for you in the session): dev database, API (`npm run dev:api`), web (`npm run dev:web`), worker (`npm run worker`).
2. Run `node scripts/demo-seed.mjs` for a fresh scene. It prints where the sign-in details are saved (`.demo/credentials.txt`, git-ignored).
3. Open `http://localhost:5173/login` and sign in as the **buyer**. Open a second terminal window at the project folder for the last scene.
4. Do a dry run first. Approving an order uses up the scene; run the seed again before each take.

## Scenes
**0:00 to 0:20, what it is.** On the sign-in page: "SupplyPiper helps small businesses compare real supplier quotes before they buy. A person approves every order. This is a demo with sample data, running locally." Sign in.

**0:20 to 0:50, the request.** Open the request page ("palm oil: 40 L", Demo Kitchen (sample)). Point at: what was asked, the two suppliers asked, "2 quotes received". "The buyer chose which suppliers see this request and what they can see."

**0:50 to 1:40, the comparison.** Click **Compare quotes**. Point at: landed total = goods + delivery + tax + fees; the two ranked quotes (NGN 101,500 vs NGN 105,000), the cheaper one promises a later delivery date; the note that this is fixed rules, not an AI summary. "Quotes are ranked by a fixed formula. Missing charges exclude a quote; nothing is guessed."

**1:40 to 2:05, the Concordium lane.** Scroll to **Verified-agent quotes: None qualify**. "A supplier's software agent can quote here only after it passes a live check against the Concordium Agent Registry and the organisation authorises it. These two quotes were typed by people, so they sit in the manual lane. Verification is identity only: not quality, not solvency."

**2:05 to 2:20, approval.** Click **Review and approve** on one quote. Point at the exact total and quote version shown. Confirm. "The approval is bound to this exact quote version and total. A human clicks it; the software never does."

**2:20 to 2:50, the real registry check (terminal).** First our own registered agent, then a third-party one. Run:
```bash
npm run check:agent -- testnet JyP9VsMjuVcYXsqsQqJ6L 3vCBVQ8AMLbyXqdk2wAtbhgAQ8kD4RMP74qNRPk967GFkTZrFC
```
"This is our own agent, registered on Concordium testnet from our wallet. The check confirms it exists, is active and has the right owner. It also passes the badge check: its Agent Card is published and its hash matches the one pinned on chain. That is identity only, not quality or solvency. A supplier agent can use the verified lane only after passing this and being authorised by its organisation." Then run:
```bash
npm run check:agent -- testnet JyP9UhTu6PeHXpm6LAhSy 3oPfuWN3BfDHa2GFstC9SkrSFkTWFKdrg2c9cLdpGjphewLJeL
```
"This is the same verifier, run against the live Concordium testnet registry. The agent here belongs to a third party and is used only to show the check working: it returns verified, with the five things it does not prove listed." Do **not** say this second one is your agent.

**2:50 to 3:00, honest close.** "Today this runs locally. Next: a real-wallet ownership proof, a testnet pilot on a public host, and a real email provider. Thank you."

## Do not say
- That anyone is using it, or any numbers of users, orders or revenue (none exist).
- That the second agent in the terminal scene is yours, or that ours is verified (it is registered only).
- That payments, mainnet or the AI features are working. AI is off in this demo and the screen says "AI assistant unavailable".
