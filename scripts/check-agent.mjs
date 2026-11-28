// Read-only check of ONE agent against the real Concordium Agent Registry, using the same verifier the product uses.
// Use it before the wallet proof, to see whether the agent would pass and, if not, exactly which check fails.
// Nothing is written anywhere and no key is needed: the token address and owner account are public on-chain data.
// Run: node --import tsx scripts/check-agent.mjs <testnet|mainnet> <token address> <owner account address>
import { RegistryVerifier, createHardenedCardFetcher, createMcpClient, decodeTokenAddress, isAccountAddress } from "../packages/concordium/src/index.ts";

const [network, tokenAddress, owner] = process.argv.slice(2);
if (!["testnet", "mainnet"].includes(network) || !tokenAddress || !owner) { console.error("Usage: node --import tsx scripts/check-agent.mjs <testnet|mainnet> <token address> <owner account address>"); process.exit(2); }
if (!decodeTokenAddress(tokenAddress)) { console.error("That token address does not decode (check for a typo; it is a base58 string, not an account address)."); process.exit(2); }
if (!isAccountAddress(owner)) { console.error("The owner is not a valid Concordium account address."); process.exit(2); }

const verifier = new RegistryVerifier({ client: createMcpClient({ url: process.env.REGISTRY_MCP_URL ?? "https://agent-registry-mcp.concordium.com/mcp" }), cardFetcher: createHardenedCardFetcher() });
const r = await verifier.verify({ network, tokenAddress, expectedOwnerAccount: owner });
console.log(JSON.stringify({ status: r.status, network: r.network, checkedAt: r.checkedAt, reasons: r.reasons, simulated: r.simulated, chainRef: r.chainRef, established: r.established, notEstablished: r.notEstablished }, null, 2));
console.log(r.status === "verified"
  ? "\nThis agent passes every registry check for that owner. The next step is the wallet-signature proof inside SupplyPiper."
  : "\nThis agent does NOT pass yet. The reasons above say which check failed; the signature proof will not change that.");
process.exit(r.status === "verified" ? 0 : 1);
