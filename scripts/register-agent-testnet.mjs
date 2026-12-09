// Registers an agent in the Concordium TESTNET Agent Registry (CIS-8004, contract <12802,0>) with YOUR Concordium Browser Wallet extension signing.
// This script never sees a private key: it builds the unsigned call, shows it to you in plain words on a local page, and the wallet extension asks you to approve and sign.
// It does not publish an Agent Card and does not make the agent "verified": registration is only the first of two steps (docs/wallet-proof-guide.md).
// Run: node --import tsx scripts/register-agent-testnet.mjs <your testnet account address> <agent_uri>
// Then open the printed http://127.0.0.1 address in Chrome (the browser with the wallet extension).
import { createServer } from "node:http";
import { credentials } from "@grpc/grpc-js";
import { ConcordiumGRPCNodeClient } from "@concordium/web-sdk/nodejs";
import { ContractAddress, ContractName, EntrypointName, TransactionHash, getEmbeddedModuleSchema, getUpdateContractParameterSchema, serializeTypeValue } from "@concordium/web-sdk";
import { build } from "esbuild";
import { createMcpClient, isAccountAddress } from "../packages/concordium/src/index.ts";

const [account, agentUri] = process.argv.slice(2);
if (!account || !agentUri) { console.error("Usage: node --import tsx scripts/register-agent-testnet.mjs <your testnet account address> <agent_uri>"); process.exit(2); }
if (!isAccountAddress(account)) { console.error("That is not a valid Concordium account address."); process.exit(2); }
if (!/^https:\/\/[^/\s]+\/\S*$/.test(agentUri)) { console.error("agent_uri must be an https URL where the Agent Card will be served."); process.exit(2); }

// SET_URI_HASH=<64 hex> TOKEN_ID=<n> switches from the first call (register) to the second (setAgentURI: point the agent at its published card and pin the card's SHA-256).
const SET_HASH = process.env.SET_URI_HASH ?? null;
if (SET_HASH && (!/^[0-9a-f]{64}$/.test(SET_HASH) || !/^[0-9]+$/.test(process.env.TOKEN_ID ?? ""))) { console.error("SET_URI_HASH must be 64 lowercase hex characters and TOKEN_ID a number."); process.exit(2); }
const REGISTRY = { index: 12802, subindex: 0, receive: SET_HASH ? "CIS-8004.setAgentURI" : "CIS-8004.register" }; // trusted testnet registry (packages/concordium/src/registry.ts)
const mcp = createMcpClient({ url: process.env.REGISTRY_MCP_URL ?? "https://agent-registry-mcp.concordium.com/mcp" });

// 1. The unsigned call, from the registry's own builder. Nothing is signed or sent here.
const built = SET_HASH
  ? await mcp.call("build_set_agent_uri", { sender: account, token_id: process.env.TOKEN_ID, agent_uri: agentUri, metadata_hash_hex: SET_HASH, network: "testnet" })
  : await mcp.call("build_register", { sender: account, agent_uri: agentUri, network: "testnet" });
if (built.isError || typeof built.value !== "object" || built.value === null) { console.error("The registry builder refused:", JSON.stringify(built.value)); process.exit(1); }
const b = built.value;
// Refuse anything but exactly the call we intend: the wallet will be asked to sign what this page shows, so check it before showing it.
if (b.network !== "testnet" || b.contract_address?.index !== REGISTRY.index || b.contract_address?.subindex !== REGISTRY.subindex || b.receive_name !== REGISTRY.receive || b.sender !== account) {
  console.error("The builder returned something other than a testnet CIS-8004 register call for your account. Refusing:", JSON.stringify({ network: b.network, contract: b.contract_address, receive: b.receive_name })); process.exit(1);
}
const energy = Number(b.suggested_energy);
if (!Number.isInteger(energy) || energy < 1000 || energy > 100000) { console.error("Unexpected energy limit:", b.suggested_energy); process.exit(1); }

// 2. The contract's own schema, read from the chain, so the wallet can show and serialise the parameters.
const grpc = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl(), { timeout: 20_000 });
const inst = await grpc.getInstanceInfo(ContractAddress.create(REGISTRY.index, REGISTRY.subindex));
const src = await grpc.getModuleSource(inst.sourceModule);
const schema = await getEmbeddedModuleSchema(src);
if (!schema) { console.error("The registry module has no embedded schema; cannot prepare the wallet call."); process.exit(1); }
// The wallet is given the schema of THIS call's parameter only (not the whole module), so it does not have to look the contract up by name.
// Before showing anything, check that serialising our JSON with that schema gives exactly the bytes the registry's own builder produced.
const paramSchema = getUpdateContractParameterSchema(schema.buffer, ContractName.fromString("CIS-8004"), EntrypointName.fromString(REGISTRY.receive.split(".")[1]), schema.type === "unversioned" ? src.version : undefined);
const ours = Buffer.from(serializeTypeValue(b.parameter_json, paramSchema.buffer.slice(paramSchema.byteOffset, paramSchema.byteOffset + paramSchema.byteLength)).buffer).toString("hex");
if (ours !== String(b.parameter_hex).toLowerCase()) {
  console.error("Parameter bytes do not match what the registry's builder produced. Refusing.");
  console.error("  ours:  ", ours.slice(0, 80));
  console.error("  theirs:", String(b.parameter_hex).slice(0, 80));
  process.exit(1);
}
console.log("Parameter bytes match the registry builder's (" + ours.length / 2 + " bytes).");
const payload = { account, agentUri, contract: REGISTRY, energy, parameter: b.parameter_json, paramSchemaBase64: Buffer.from(paramSchema).toString("base64") };

// 3. The page. Bundled with the SDK so the transaction payload uses the SDK's own types.
const pageSource = `
import { AccountTransactionType, CcdAmount, ContractAddress, Energy } from "@concordium/web-sdk";
const $ = (id) => document.getElementById(id);
const p = await (await fetch("/payload.json")).json();
$("agent").textContent = p.agentUri; $("acct").textContent = p.account; $("contract").textContent = p.contract.index + "," + p.contract.subindex + "  (testnet CIS-8004 registry)";
$("entry").textContent = p.contract.receive; $("energy").textContent = String(p.energy);
$("param").textContent = JSON.stringify(p.parameter, null, 2);
const say = (t, bad) => { $("status").textContent = t; $("status").className = bad ? "bad" : "ok"; };
const wallet = await new Promise((resolve) => {
  if (window.concordium) return resolve(window.concordium);
  window.addEventListener("concordium#initialized", () => resolve(window.concordium), { once: true });
  setTimeout(() => resolve(window.concordium), 5000);
});
if (!wallet) say("No Concordium Browser Wallet found. Open this page in Chrome with the wallet extension installed and unlocked, then reload.", true);
let connected = null;
$("connect").onclick = async () => {
  try {
    const accounts = await wallet.requestAccounts();
    if (!accounts.includes(p.account)) { say("The wallet did not share " + p.account + ". Connect that account (the one you want to own the agent) and try again.", true); return; }
    connected = p.account; $("send").disabled = false; say("Connected to " + connected + ". Review the details above, then press Sign and send.");
  } catch (e) { say("Connection was not approved: " + (e?.message ?? e), true); }
};
$("send").onclick = async () => {
  if (!connected) return;
  $("send").disabled = true;
  try {
    const hash = await wallet.sendTransaction(connected, AccountTransactionType.Update,
      { amount: CcdAmount.zero(), address: ContractAddress.create(p.contract.index, p.contract.subindex), receiveName: p.contract.receive, maxContractExecutionEnergy: Energy.create(p.energy) },
      p.parameter, { type: "parameter", value: p.paramSchemaBase64 });
    say("Submitted. Transaction hash: " + hash + ". Waiting for it to finalise (about a minute); you can close this page.");
    await fetch("/result", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hash: String(hash) }) });
  } catch (e) { say("Not sent: " + (e?.message ?? e), true); $("send").disabled = false; }
};
`;
const bundle = (await build({ stdin: { contents: pageSource, resolveDir: process.cwd(), loader: "js" }, bundle: true, platform: "browser", format: "esm", target: "es2022", write: false, logLevel: "silent" })).outputFiles[0].text;
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Register agent on Concordium testnet</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#14231f}code,pre{background:#eef3f1;padding:.15rem .35rem;border-radius:4px;word-break:break-all}pre{padding:.7rem;white-space:pre-wrap}
dt{font-weight:600;margin-top:.6rem}dd{margin:0}button{font:inherit;padding:.6rem 1rem;border-radius:8px;border:1px solid #1d6b57;background:#1d6b57;color:#fff;margin:.3rem .5rem .3rem 0;cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}
.ok{color:#14532d}.bad{color:#9a1b1b;font-weight:600}.box{border:1px solid #c7d6d1;border-radius:10px;padding:1rem;background:#f7faf9}</style>
<h1>Register an agent on Concordium <u>testnet</u></h1>
<p class="box">You will be asked in your wallet to sign <strong>one transaction on the Concordium TESTNET</strong>. It calls the agent registry to create an agent registration owned by your account. It costs a small fee in <strong>test CCD, which have no real value</strong>, and does not transfer CCD to anyone. It does <strong>not</strong> make the agent “verified”: that needs a published Agent Card in a second step. Nothing here asks for your seed phrase or private key; never enter one.</p>
<dl><dt>Account that will own the agent</dt><dd><code id="acct"></code></dd><dt>Registry contract</dt><dd><code id="contract"></code></dd><dt>Entrypoint</dt><dd><code id="entry"></code></dd>
<dt>Agent card address that will be recorded (agent_uri)</dt><dd><code id="agent"></code></dd><dt>Maximum energy</dt><dd><code id="energy"></code></dd><dt>Parameter sent to the contract</dt><dd><pre id="param"></pre></dd></dl>
<p><button id="connect">1. Connect wallet</button><button id="send" disabled>2. Sign and send</button></p><p id="status" role="status">Loading…</p>
<script type="module">${bundle.replace(/<\/script/gi, "<\\/script")}</script>`;

let finished = false;
const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); res.end(html); return; }
  if (req.method === "GET" && req.url === "/payload.json") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(payload)); return; }
  if (req.method === "POST" && req.url === "/result") {
    let body = ""; for await (const c of req) { body += c; if (body.length > 1000) break; }
    res.writeHead(204).end();
    try { await finish(JSON.parse(body).hash); } catch (e) { console.error("Could not read the result:", e.message); }
    return;
  }
  res.writeHead(404).end();
});
async function finish(hash) {
  if (finished || !/^[0-9a-fA-F]{64}$/.test(hash)) return; finished = true;
  console.log("\nTransaction submitted:", hash, "\nWaiting for finalisation…");
  try {
    const outcome = await grpc.waitForTransactionFinalization(TransactionHash.fromHexString(hash), 180_000);
    console.log("Finalised. Outcome:", JSON.stringify(outcome.summary?.type ?? outcome.summary, (_k, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 300));
    const mine = await mcp.call("agents_by_owner", { owner_account: account, network: "testnet" });
    console.log("Your agents in the testnet registry now:", JSON.stringify(mine.value).slice(0, 1500));
    console.log("\nSee it on CCDScan: open https://testnet.ccdscan.io/ and search for the transaction hash above.");
  } catch (e) { console.error("Could not confirm finalisation:", e.message, "\nCheck the hash on CCDScan before doing anything else."); }
  server.close(); setTimeout(() => process.exit(0), 200);
}
server.listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () => console.log(`\nOpen http://127.0.0.1:${server.address().port} in Chrome (the browser with your Concordium wallet extension).\nThe page shows exactly what the wallet will ask you to sign. Press Ctrl+C to stop without sending anything.`));
