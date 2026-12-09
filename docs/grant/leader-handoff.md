# SupplyPiper: handoff for the project leader (Encode Club final submission)

Deadline: **Thursday 10 December 2026, 12:59 AM Lagos.** Everything below is true as of 9 Dec 2026 evening. Do not add claims that are not here.

## What SupplyPiper is, in one line
A procurement helper for small businesses (first scope: palm oil, Lagos): compare real supplier quotes side by side, with a person approving every order. Supplier software agents can enter a "verified" lane only after a check against the Concordium Agent Registry.

## Form fields (copy these)

**Link to code:** https://github.com/Ahntonee/Supplypiper

**Demo video link:** _(paste the unlisted YouTube link after recording)_

**Testnet link:**
https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=d4d5c531fa61ec2b8d7dbd1c94992ec09f83f1e0145067e243fe29627b716646
(The registration of our agent in the Concordium testnet Agent Registry. Page shows SUCCESS.)

**Which Concordium components does your project use?** Tick exactly these two:
- [x] **Agent Registry & Verified by Concordium badge**: we registered Agent #2153 on testnet and check agents against the registry. We do **not** hold the Verified badge yet (no Agent Card published); the form box is about the component we use.
- [x] **Agent Registry MCP server**: the product reads the registry through Concordium's hosted MCP server.
- Leave unticked: Concordium ID / Verify and Access, x402 payments, Protocol-Level Tokens, Sponsored transactions, A2A, Other. None of these is built or used.

**Your path to mainnet:** copy the text under "Your path to mainnet" in `docs/grant/submission-answers.md`.

**Live demo link:** https://supplypiper-demo.onrender.com/
(Sample data, simulated verification, free hosting: the first load can take about a minute to wake up. Use the "Try the demo" buttons on the sign-in page. The Concordium page is at /concordium once the latest deployment finishes.)

**Presentation link:** skip (optional).

## Demo video (up to 3 minutes). Record the live site, not localhost
Say only what is on screen. Leave the "Demo — sample data" banner in frame.

1. **0:00–0:20 What it is.** Open https://supplypiper-demo.onrender.com/login. "SupplyPiper helps small businesses compare real supplier quotes before they buy. A person approves every order. This is a demo with sample data." Press **Sign in as buyer**.
2. **0:20–0:50 The request.** Open the "palm oil: 40 L" request. Point at what was asked, the two suppliers, "2 quotes received".
3. **0:50–1:40 The comparison.** Click **Compare quotes**. Point at the landed total (goods + delivery + tax + fees), the two ranked quotes (NGN 101,500 vs NGN 105,000), and that the cheaper one promises a later date. "Ranked by a fixed formula, not an AI summary. A missing charge excludes a quote; nothing is guessed."
4. **1:40–2:00 The Concordium lane.** Scroll to "Verified-agent quotes: None qualify". "A supplier's software agent can quote here only after a live check against the Concordium Agent Registry and the organisation authorises it. These quotes were typed by people. Verification is identity only: not quality, not solvency."
5. **2:00–2:40 Real Concordium check.** Open `/concordium` (https://supplypiper-demo.onrender.com/concordium). Press **Connect Concordium wallet** (Chrome, wallet unlocked) or paste the account address `3vCBVQ8AMLbyXqdk2wAtbhgAQ8kD4RMP74qNRPk967GFkTZrFC`. Show **Agent #2153: Active, owned by this account** and **"Not verified yet"**. "This is our own agent, registered on Concordium testnet from our wallet. It is registered, not yet verified: we haven't published its Agent Card. The product won't let it into the verified lane until it passes."
6. **2:40–3:00 Honest close.** "Today this is a demo on testnet with sample data. Next: publish the agent card so it can earn the verified badge, a real-wallet ownership proof, a testnet pilot, and a real email provider. Thank you."

**Do not say:** that anyone is using it or any user, order or revenue numbers (none); that our agent is verified (it is only registered); that payments, mainnet or AI features work (they are not built or are off).

## If the live page is not ready or fails
Record scene 5 from a local copy, or show the CCDScan transaction page instead (it shows SUCCESS). Do not edit claims to fit.
