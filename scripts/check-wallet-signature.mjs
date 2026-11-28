// Diagnostic: does what YOUR wallet returned verify against the account's on-chain keys, and does it have the shape SupplyPiper expects?
// It records nothing, creates no proof and needs no key. It reads the account's public keys from a Concordium node (read-only).
// Typical use: copy the message from the "Prove ownership" screen into message.txt, sign it in the wallet, save the wallet's output as signature.json,
// then run this to see the verdict and any shape or message problem BEFORE pasting into the product (the challenge expires after 10 minutes).
// Run: node --import tsx scripts/check-wallet-signature.mjs <account address> <message file> <signature json file> [testnet|mainnet]
import { readFileSync } from "node:fs";
import { createGrpcAccountProvider, isAccountAddress, verifyOwnership } from "../packages/concordium/src/index.ts";

const [account, messageFile, signatureFile, network = "testnet"] = process.argv.slice(2);
if (!account || !messageFile || !signatureFile || !["testnet", "mainnet"].includes(network)) { console.error("Usage: node --import tsx scripts/check-wallet-signature.mjs <account> <message file> <signature json file> [testnet|mainnet]"); process.exit(2); }
if (!isAccountAddress(account)) { console.error("That is not a valid Concordium account address."); process.exit(2); }

const message = readFileSync(messageFile, "utf8");
const raw = readFileSync(signatureFile, "utf8").replace(/^﻿/, "");
const notes = [];
if (message.includes("\r")) notes.push("The message contains carriage returns (CRLF). The server signs LF line endings only, so a message saved on Windows can fail to verify. Save it with LF endings, or paste it exactly as shown.");
if (/\s$/.test(message)) notes.push("The message ends with whitespace/newline. The product's message has no trailing newline; a stray one changes the signed bytes.");
let signature;
try { signature = JSON.parse(raw); } catch { console.error("The signature file is not valid JSON. SupplyPiper expects the signature object, for example {\"0\":{\"0\":\"<128 hex characters>\"}}."); process.exit(1); }

// Shape the product accepts: credential index -> key index -> 128 hex characters (the SDK's AccountTransactionSignature).
const shapeProblems = [];
if (typeof signature !== "object" || signature === null || Array.isArray(signature)) shapeProblems.push("Top level must be an object keyed by credential index.");
else {
  if (Object.keys(signature).length === 0) shapeProblems.push("The object is empty.");
  for (const [cred, keys] of Object.entries(signature)) {
    if (!/^\d+$/.test(cred)) shapeProblems.push(`Top-level key "${cred}" is not a credential index (a number). Your wallet may wrap the signature in another field: report the exact top-level keys you see (not the values).`);
    else if (typeof keys !== "object" || keys === null) shapeProblems.push(`Credential ${cred} is not an object of key indexes.`);
    else for (const [k, sig] of Object.entries(keys)) if (!/^\d+$/.test(k) || typeof sig !== "string" || !/^[0-9a-fA-F]{128}$/.test(sig)) shapeProblems.push(`Credential ${cred}, key "${k}" is not a 128-character hex signature.`);
  }
}
console.log(JSON.stringify({ topLevelKeys: typeof signature === "object" && signature ? Object.keys(signature) : null, shapeAccepted: shapeProblems.length === 0, shapeProblems, notes }, null, 2));
if (shapeProblems.length) process.exit(1);

const provider = await createGrpcAccountProvider();
const verdict = await verifyOwnership({ storedMessage: message, submittedMessage: message, expiresAt: new Date(Date.now() + 60_000), network, account, signature, provider });
console.log(JSON.stringify({ verdict }, null, 2));
console.log(verdict.ok
  ? "\nThe signature verifies against this account's current on-chain keys. This was a diagnostic only: no proof was recorded. Use the same wallet flow inside SupplyPiper with a fresh challenge."
  : `\nNot verified (${verdict.reason}). BAD_SIGNATURE usually means the wrong account, a different message than was signed, or a wallet that signs in a different format.`);
process.exit(verdict.ok ? 0 : 1);
