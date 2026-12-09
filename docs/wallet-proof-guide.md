# Real-wallet ownership proof on testnet: guide

Goal: show, once, that a person controlling a real Concordium testnet account that owns a registered testnet agent can prove it inside SupplyPiper. **This has not been done yet.** Until it is, the product's own claim stays "tested with SDK-made signatures only".

You sign; nothing here needs your private key, seed phrase or any file from your wallet, and none of it should ever be pasted into chat, a ticket or this repository. The message you sign cannot move funds.

## Before you start
- A testnet account that is the **owner** of a registered agent in the testnet CIS-8004 registry (`<12802,0>`), and the agent's **token address** (a base58 string; it is not the account address).
- A wallet that can sign an arbitrary text message with that account.
- A SupplyPiper instance you can sign in to (local dev is fine: `npm run db:dev`, `npm run dev:api`, `npm run dev:web`), with `VERIFICATION_ADAPTER=real` and `SUPPLYPIPER_MODE=testnet` for the API, and an organisation with the supplier capability.

## Step 1: check the agent first (read-only, no wallet)
```bash
npm run check:agent -- testnet <token address> <owner account address>
```
Expected for a usable agent: `status: verified`. If it says anything else, the `reasons` name the failing check (card missing or not matching its on-chain hash, bad badge, wrong owner, revoked). Fix that first: **only 1 of 200 sampled testnet agents passed every check**, so this is the likely stumbling block and a signature will not change it. Publishing a correct Agent Card is not built yet.

## Step 2: get a challenge
In SupplyPiper, register the agent (Agents page), choose **Prove ownership**. A one-time message appears. It expires in **10 minutes**; use it once.

## Step 3: sign it in your wallet
Sign that exact message with the owner account. Save the wallet's output as a file (for example `signature.json`) and the message as `message.txt` with **LF** line endings and **no trailing newline** (copy it exactly as shown).

## Step 4 (optional but recommended): check your wallet's output before pasting
```bash
npm run check:signature -- <owner account address> message.txt signature.json
```
It reports whether the file has the shape the product accepts (`{"<credential>":{"<key>":"<128 hex>"}}`), warns about line-ending or trailing-whitespace problems, and verifies against the account's current on-chain keys. It records nothing. If the shape is rejected, send me the **top-level key names only** (never the values) and I will adapt the parser to your wallet's real format and add a test for it.

## Step 5: paste into SupplyPiper
Paste the account address and the signature, choose **Verify signature**. On success the agent shows "proven"; running **Check** then gives `verified`. Separately, an organisation owner must grant **authority** before the agent can quote in the verified lane.

## What to capture as evidence
Screenshots of the proven state and the verified check (no private data), and the date. Then update `docs/integration-research.md` ([Open / blocked] ownership item) and `docs/grant/evidence-package.md` (section 2, "Not done on Concordium").

## Known unknowns
- The exact output format of your wallet has **not** been confirmed against our parser. The SDK's own type is credential index → key index → hex, which our parser matches; whether the wallet returns exactly that is what this exercise settles.
- Some wallets show a multi-line message differently; if verification fails with the right account, compare the signed text byte for byte.
- Registration has a helper script (below); the second step (publishing the Agent Card and pinning its hash with `build_set_agent_uri`) is not built yet. The registry's `build_*` tools produce unsigned transactions that you sign in your own wallet; the live testnet tool list does include `build_set_agent_uri` (seen 2026-12-09).

## Registering an agent on testnet (first of two steps)
`scripts/register-agent-testnet.mjs` builds the registry's `CIS-8004.register` call for your account and serves a local page (127.0.0.1 only) that shows exactly what will be signed; your **Concordium Browser Wallet extension** asks you to approve it. The script never sees a key and refuses to proceed unless the call targets the testnet registry `<12802,0>` and the `register` entrypoint.
```bash
node --import tsx scripts/register-agent-testnet.mjs <your testnet account> <agent_uri>
```
This only records the agent and the address where its card will be served. It does **not** make the agent verified: that needs a second step (publish the Agent Card with the minted token address, then pin its SHA-256 on-chain with `build_set_agent_uri`). Tested here without a wallet: payload and schema preparation, the safety refusal and the page; **the wallet signing itself has not been run**.
