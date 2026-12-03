# SupplyPiper: evidence package

*Source clearly. Approve confidently.*

Prepared 2026-11-28 from the repository (`https://github.com/Ahntonee/Supplypiper`, branch `main`). Every statement below points at a file or a command that reproduces it. Nothing here is a grant requirement checklist: **the specific programme's criteria were not provided**, so this package states what exists and what does not, and the owners map it to the programme's own form.

## 1. What the product is
A procurement workflow for small businesses. A buyer publishes a request, invited suppliers (or their software agents) quote, the buyer compares genuine quotes, and **a human approves every order**. First scope: palm oil, one delivery area in Nigeria, NGN. Workflow detail: `docs/workflows.md`.

## 2. How Concordium is used
| Claim | What it rests on | How to check |
|---|---|---|
| Supplier agents are checked against the real **Concordium Agent Registry** (CIS-8004), not a stand-in. A pass needs: a well-formed token address for the right network registry, an active agent, an on-chain owner equal to the proven owner, a card whose SHA-256 matches the on-chain anchor, and a badge that agrees with the chain. | `packages/concordium/src/registry.ts`, `docs/agent-accountability.md` | `npx vitest run packages/concordium` (56 tests, offline) |
| The verifier was exercised against **live testnet data**, read-only (no keys, no funds). | 5 live tests passed on 2026-11-10 against the hosted registry, real card hosts and a testnet gRPC node | `LIVE_CONCORDIUM=1 npm run test:live` (opt-in; skipped by default and reported as skipped) |
| Ownership of an agent is shown by a **wallet signature** over a one-time challenge, verified against the account's on-chain credentials. A pasted address is never trusted. | `packages/concordium/src/ownership.ts`; negative cases covered in tests | `npx vitest run packages/concordium/src/ownership.test.ts` |
| **Organisation authority** is a separate act by the organisation owner, bound to one owner account; the database refuses authority without a proven owner. | `docs/agent-accountability.md`; `tests/integration/agents.test.ts` | `npx vitest run tests/integration/agents.test.ts` (needs `npm run db:dev`) |
| Identity checks gate money-relevant steps: a quote from an agent enters the verified lane only with a fresh `verified` result and valid authority, and the identity is **re-checked at the moment of approval**; an outage returns `VERIFICATION_NOT_FRESH` and creates no order. | `docs/agent-accountability.md` ("Where it gates decisions"), integration tests | same as above; browser journey `npm run e2e:lane` |
| Honest reading of the live registry: of **200 testnet agents scanned (2026-11-10)**, all 200 were active, 125 had a fetchable card, 83 had a card whose hash matched the chain, and **1** had a badge that validated. This is why the product treats a partial match as "not verified". | `docs/registry-valid-agents-testnet.json`, `docs/registry-probe-testnet.json`, `docs/registry-probe-mainnet.json` | `node scripts/find-valid-agents.mjs` (read-only, network) |
| Verification is described as **identity only**: it is not product quality, business registration, ability to fulfil, solvency or endorsement by Concordium. These five limits are returned with every result and shown in the interface. | `docs/agent-accountability.md`, web UI | open any agent verification screen |
| Demo, testnet and production are separate: demo uses a simulated checker and labels every result simulated; testnet and production use the real registry with no fallback; startup refuses the mock adapter outside demo. | `apps/api/src/config.ts` | `node --import tsx scripts/rehearse-deploy.mjs` (guard checks) |

**Not done on Concordium:** no positive proof from a real wallet has been produced (only the negative path is shown against a real node: a signature from a throwaway key is correctly rejected); agent registration and card publishing are not built; **mainnet has never been run** (read-only probe output only); payments (x402) are disabled and not built. Escrow, lending and custody are out of scope.

## 3. Delivered stages (git history)
| Date | Commit | Stage |
|---|---|---|
| 2026-11-09 | `91e1105`, `5925ebf`, `a0b3264` | Domain rules, schema, auth, organisations, roles, tenant isolation; procurement API (requests, versioned quotes, deterministic comparison, approval bound to the exact quote version and total, orders, receipt, discrepancies) |
| 2026-11-10 | `389c5d1`, `f70d46d`, `bd5ce9e` | Web app foundation and design system; buyer decision screens; supplier workspace |
| 2026-11-10 | `5685ad0` | Concordium agent accountability |
| 2026-11-13 | `c3b01a3` | Optional AI assistant and a rule-based supplier quote agent (no AI model writes a price) |
| 2026-11-13 | `3486715` | Email worker: durable outbox delivery, notifications, account recovery |
| 2026-11-28 | `3088bba` | Retention cleanup for operational tables |

## 4. Verification evidence (as of 2026-11-28)
| What | Result | Command / file |
|---|---|---|
| Type check | clean | `npm run typecheck` |
| Automated tests | **229 passed, 5 skipped** (the opt-in live Concordium tests), 0 failed. Integration tests run against real PostgreSQL. | `npx vitest run` |
| Browser journeys (real Chrome) | buyer, supplier, verified-lane, AI features, email-worker: each at 390, 768 and 1440 px; automated accessibility checks (axe) 0 violations; no horizontal scroll; no unexpected console errors. Last run for all five: 2026-11-13. | `npm run e2e`, `e2e:supplier`, `e2e:lane`, `e2e:ai`, `e2e:worker`; results `docs/e2e-*.json`; 138 screenshots in `docs/screenshots/` |
| Colour contrast | all token pairs pass | `npm run contrast` |
| Deployment rehearsal | 33 steps passed on a scratch database (Windows, testnet mode); graceful shutdown **not** rehearsed | `node --import tsx scripts/rehearse-deploy.mjs`; `docs/deploy-rehearsal-results.json`; `docs/deployment.md` |
| Tamper-evident audit trail | design and tests | `docs/audit-and-tamper-detection.md` |
| Mutation checks | removing a worker lease fence, removing `SKIP LOCKED` and breaking a retention rule were each caught by a test (then restored) | `docs/qa-report.md` |
| Full QA log with dates | | `docs/qa-report.md`, `docs/build-status.md` |

## 5. Honest limits (read with the table above)
- **Pilot-grade build in demo or testnet mode.** It has never served real users, real money or real suppliers.
- **No real email provider** has been chosen or exercised; the SMTP adapter is tested only against a local test server. No sender-domain authentication, no bounce handling.
- **The real AI provider has never been exercised** (no key was available). Without a provider, AI features say "unavailable" and the product works fully without them. The AI assistant never saves, publishes or approves anything.
- **Not deployed:** no host, domain, TLS, CI or backup procedure exists, and no container image has been built (a Dockerfile and an nginx config are untested drafts). The API and worker do build to plain JavaScript (`npm run build:server`) and the rehearsal runs those built files. No backup/restore drill was possible (no `pg_dump` on the development machine). See `docs/deployment.md`.
- **Not tested:** Safari, Firefox, Android, keyboard-only and screen-reader passes, load, or failover.
- **Retention:** cleanup exists for the outbox, notifications, sessions, tokens and login attempts. **No retention decision has been made** for the audit trail, orders, quotes, AI run traces, analytics or feedback.
- **One unexplained observation:** the first run of the worker integration tests showed three failures that did not recur in later runs; recorded in `docs/qa-report.md` as unexplained.
- **No metrics are claimed.** There are no users, revenue, transaction volumes or customer commitments in this package because none exist.

## 6. Ownership, rights and applicant details: owners must supply
Recorded as stated in the project brief, **not a legal record** (`docs/ownership-and-rights-checklist.md`):
- SupplyPiper is split **50/50**. The second owner is **"Not specified in this brief"**; this package does not name them.
- Applicant company, authorised representative, authority to apply, how the 50/50 is documented, licence scope, who receives funding and owes deliverables, and control of the repository, domain and production data are all **Not specified in this brief**. Nothing here is a declaration of rights or authority.
- The partners report being registered and approved; the category is **not specified**, and this must not be read as a grant award, payment or company detail.
- **No open-source licence is chosen** and copyright is not assigned to either owner. Whether the repository is public is a decision for the owners; this package does not assert its visibility.
- A third-party licence attribution file has not been generated.

## 7. Suggested next work, in order
1. Owners decide the applicant, rights and repository-visibility questions in section 6.
2. Obtain a **real-wallet ownership proof on testnet** and build agent registration and card publishing (needs a testnet wallet signature from an owner).
3. Choose an email provider and sender domain; run a small, explicitly approved, allow-listed pilot send.
4. Run the real AI provider once under a capped budget, with the spend approved.
5. Deploy a testnet pilot: pick a host, add TLS and a backup procedure, rehearse on Linux including graceful shutdown, and wire alerts to `/health/worker` and the dead-letter count.
