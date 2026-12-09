# Final submission: draft answers

Form: encodeclub.com, "Final Submissions". Deadline **Thursday 10 December 2026, 12:59 AM Africa/Lagos**. Every statement below is backed by the repository (see `docs/grant/evidence-package.md`). Copy only what you are comfortable standing behind; change anything that is not true for you.

## Link to demo video (required)
A public video of up to 3 minutes showing the core flow working. Script: `docs/grant/demo-script.md`. **Not yet recorded.** Upload it somewhere public (YouTube unlisted works) and paste the link.

## Testnet link (required)
A CCDScan or CCDExplorer link to your agent, contract or transactions on Concordium testnet.

**What exists (checked 2026-12-09, each link loaded and read):** an agent registered in the testnet CIS-8004 registry <12802,0> from the project's wallet: Agent #2153, token `JyP9VsMjuVcYXsqsQqJ6L`, Active, owner = the project's account. Registration transaction (shows SUCCESS, Update Smart Contract, 9 Dec 2026 17:58 Lagos):

`https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=d4d5c531fa61ec2b8d7dbd1c94992ec09f83f1e0145067e243fe29627b716646`

Optional extra (registry's own check of the agent): `https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9VsMjuVcYXsqsQqJ6L`

**Be clear about what it is:** the agent is registered **and its Agent Card is published and pinned on chain** (second transaction, SUCCESS): `https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=72bcc02bd6f5affa30e131817e512453da2e075f912ed30f6d1d6a1b690f7216`. The registry's own badge check now says `badge_valid: true`, and our verifier returns verified. Verification here means identity checks only: not quality, solvency or endorsement.

## Which Concordium components does your project use? (required, multi-select)
- **Agent Registry & Verified by Concordium badge: select** (Agent #2153 is registered, Active, with its Agent Card published and the badge check valid on testnet). The product checks supplier agents against the real registry and its badge before their quotes enter the verified lane, and again at approval (`docs/agent-accountability.md`). Tested against live testnet data.
- **Concordium ID / Verify and Access: do not select.** The product does not use it.
- Other options below the fold were not visible in the screenshots. Select one only if the repository actually uses it; payments (x402) are **not** built, so do not select anything payment-related.

## Your path to mainnet (required)
Copy-ready (about 1,500 characters):

> SupplyPiper helps small businesses source goods (first scope: palm oil, one delivery area in Lagos) by comparing genuine supplier quotes. A human buyer approves every order. On Concordium, supplier software agents are checked against the Agent Registry (CIS-8004) before their quotes enter the "verified" lane, and the check is repeated at the moment of approval.
>
> Where we are: a working build that runs in testnet mode, 229 automated tests, and a verifier checked against live testnet registry data. It is not deployed and has no real users yet.
>
> What is left before real users: (1) a real-wallet ownership proof inside the product (our testnet agent #2153 is registered with a published card and a valid badge check, but the product's own wallet-signature proof has not yet run with a real wallet) (the proof check is built and tested with SDK-made signatures); (2) a testnet pilot on a public HTTPS host with backups and alerting (build and deployment templates exist, untested on Linux); (3) a real email provider with sender-domain authentication; (4) running the verifier against the mainnet registry (read-only probes done; never run inside the product); (5) the owners' decisions on applicant company details, licensing and data retention. Payments are out of scope for now.
>
> Who and how: a small invited group of buyers and suppliers in Nigeria on testnet with no real money first, then mainnet identity checks for supplier agents while humans still confirm every order. No users, revenue or customer commitments exist yet.

## Link to presentation (optional)
None made. Skip, or make a short deck if there is time.

## Live demo link (optional)
If the Render demo is live and you have loaded it, paste its https://...onrender.com address. Otherwise leave blank. Never paste a localhost address.

## Before you press Submit
- The button reads "Submit Checkpoint": confirm on the site whether this is the final submission or an interim one.
- Open every link in a private window to confirm it works for someone who is not signed in to anything.
- Do not paste a seed phrase, private key or wallet export anywhere in the form.
