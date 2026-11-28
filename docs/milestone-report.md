# SupplyPiper: milestone report

*Source clearly. Approve confidently.*
Report date: 13 November 2026. Repository: https://github.com/Ahntonee/Supplypiper (branch `main`, latest commit `3486715`).

## 1. Summary
SupplyPiper is a procurement workflow for small businesses: a buyer asks for supplies, invited suppliers quote, the buyer compares genuine quotes and a human approves an order. First scope: palm oil, one delivery area in Nigeria, NGN.

This milestone completes the **email worker and notifications** stage, on top of the stages already delivered: foundation, procurement API, buyer and supplier screens, Concordium agent accountability, and optional AI assistance. The product now works end to end in a demo environment, from sign-up through order receipt, with queued emails actually being delivered (to a development inbox), in-app notifications, and working password-reset and invitation pages.

**Honest status:** this is a working pilot-grade build in demo mode. No real email provider, real AI provider, real wallet or payment flow has been exercised (see section 5).

## 2. Delivered this milestone: email worker and notifications
- **Durable outbox delivery** (`apps/worker`). Emails are queued in the same database transaction as the change that causes them, so a rolled-back change never sends an email. A separate worker process delivers them.
- **Reliability.** Two workers never send the same event at once (database claim with `FOR UPDATE SKIP LOCKED`). A crashed worker's claim expires after 2 minutes and another worker takes over. Failed sends retry with growing delays (30 s up to 1 h, with jitter), then go to a dead-letter state. Events that can never succeed (rejected recipient, unknown template, malformed data) are dead-lettered immediately. Delivery is **at-least-once, not exactly-once**: a crash at the wrong moment can produce a duplicate, which is recognisable by its Message-ID and idempotency header.
- **Providers.** A development inbox (messages stored in the database, nothing leaves the machine) and an SMTP provider. The SMTP provider has been tested only against a local test SMTP server.
- **Safeguards for real email.** Live sending is refused at startup unless there is a configured sender, an explicit `EMAIL_LIVE_APPROVED=true`, and, outside production, an allow-list of recipient domains. Production refuses the development inbox. Demo and testnet emails are labelled as such.
- **Privacy of content.** Notification emails and in-app notices say that something happened and where to look. They carry no prices, budgets, addresses or business names.
- **In-app notifications.** Created in the same transaction as the change, private to each user, with a header bell showing the unread count and a notifications page. Opening a notice for another of the person's organisations switches to that organisation first.
- **Pages the emails link to.** Forgot password, reset password (single use, signs out other sessions), and invitation acceptance (works when signed out, then returns after sign-in; accepting is an explicit click so the single-use link is not spent by accident).
- **Operations.** `npm run worker`, `npm run worker:stats`, `npm run worker:dead`, an admin `requeue` command, and `GET /health/worker` (503 when the heartbeat is stale). Runbook: `docs/email-worker.md`.

## 3. Whole product to date
| Stage | What exists |
|---|---|
| Foundation | API with structured errors and config guards; PostgreSQL schema with integrity constraints and tamper-evident audit; sign-up, verification, sign-in, sessions with CSRF; organisations, roles, invitations and tenant isolation; responsive web shell and design system |
| Procurement | Requests and publishing with explicit consent on what suppliers see; versioned supplier quotes; deterministic comparison with exclusions and reasons; approval bound to the exact quote version and total; transactional order creation; supplier accept/decline with stock reservation; delivery progress; buyer-only receipt; preserved conflicting reports; evidence export |
| Buyer and supplier screens | Full browser journeys for both sides at phone, tablet and desktop widths |
| Concordium accountability | Real agent-registry verifier checked against live testnet data; wallet-signature ownership proof; separate organisation authority; gating of the verified lane and of order approval |
| AI assistance | Optional buyer assistant (proposes a request, explains a comparison; output re-validated by rules and never saves, publishes or approves) and a **rule-based** supplier quote agent (no AI model) |
| Email worker | As in section 2 |

Rules held throughout: no invented quotes, stock, verification or metrics; a human approves every order; AI output is labelled; identity verification is never presented as quality, registration, solvency or endorsement; demo, testnet and production are kept separate; unfinished integrations are visibly marked as unfinished.

## 4. Evidence
- `npm run typecheck`: clean.
- `npx vitest run`: 14 test files passed, 1 skipped; **220 tests passed, 5 skipped** (the opt-in live Concordium tests). Integration tests run against real PostgreSQL.
- Browser journeys (Playwright with Chrome), each at 390, 768 and 1440 px, with automated accessibility checks (axe) reporting zero violations, no horizontal scroll and no console errors: buyer, supplier, verified-lane, AI features and the new email-worker journey. All five pass.
- Worker integration tests cover: delivery, concurrent workers sending each event once, retry then success, permanent failure, maximum attempts, poison events, allow-list suppression, lease recovery without taking live locks, fenced updates, requeue, health endpoint, and a real local SMTP server (success, 550 permanent, 451 and refused connection transient).
- Mutation checks: removing the lease fence, and separately removing `SKIP LOCKED`, each made a test fail; both restored.
- Defects found by testing and fixed this milestone: numeric worker settings validated too late (a bad value silently used the default); dev inbox did not refresh after delivery; two controls shared one accessible name.
- Full detail: `docs/qa-report.md`, `docs/build-status.md`, `docs/email-worker.md`, screenshots in `docs/screenshots/`.

## 5. Not done and known limits
- **No real email provider** chosen or credentialed; live delivery never exercised; no sender-domain authentication (SPF/DKIM/DMARC); no bounce handling; no notification preferences; no push channel.
- **Real AI provider never exercised** (no key was available); only a scripted model. With no provider, AI features say "unavailable" and the product works fully without them.
- **No positive real-wallet proof** of agent ownership; agent registration and card publishing not built; mainnet never run. Only 1 of 200 sampled testnet agents passed every badge check, which shaped the design.
- **Payments** (x402) disabled and not built. Escrow, lending and custody are out of scope.
- Not yet built: final QA and deployment rehearsal, grant evidence package, retention for AI runs and other records (cleanup of outbox, notifications, sessions and tokens was added after this report), alert routing, settings and member-management screens, request expiry jobs.
- One unexplained observation: the first run of the worker integration tests showed three failures that did not recur in four later runs. Recorded as unexplained in the QA report.
- Not tested: Safari, Firefox, Android, keyboard-only and screen-reader passes, load.
- Ownership: split 50/50; the second party is recorded as "Not specified in this brief". No open-source licence has been chosen.
- Environment note: the development machine's disk is nearly full (about 0.5 GB free), which limits further browser runs.

## 6. Proposed next steps
1. Choose an email provider and sender domain; configure SPF/DKIM/DMARC; run a small allow-listed pilot send with the operator's explicit approval.
2. Run the real AI provider once under a capped budget, with approval of the spend.
3. Build agent registration and publishing, and obtain a real-wallet ownership proof on testnet.
4. Alert routing on `/health/worker` and the dead-letter count.
5. Deployment rehearsal and the grant evidence package.
