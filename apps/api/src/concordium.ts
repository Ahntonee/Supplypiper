import { Router } from "express";
import { encodeTokenAddress, isAccountAddress, type RegistryClient } from "@supplypiper/concordium";
import { ApiError } from "./errors";

const TESTNET_REGISTRY = { index: 12802n, subindex: 0n };
const BADGE_URL = "https://agent-registry-mcp.concordium.com/v1/badge-check/";

export interface AccountAgent {
  tokenId: number; tokenAddress: string; status: string; registeredAt: string | null; ownerIsThisAccount: boolean;
  /** The registry's own badge check. False with no card published; we never upgrade it. */
  badgeValid: boolean | null; badgeIssues: string[];
}
export interface AccountCheck { network: "testnet"; registry: string; address: string; source: string; checkedAt: string; agents: AccountAgent[]; note: string }

/** Read-only lookup in the live TESTNET agent registry: which agents this account owns and what the registry's badge check says. It proves nothing about who is holding the account. */
export function concordiumRouter(registry: RegistryClient, fetchImpl: typeof fetch = fetch): Router {
  const r = Router();
  const cache = new Map<string, { at: number; body: AccountCheck }>();
  r.get("/concordium/account/:address", async (req, res) => {
    const address = req.params.address;
    if (!isAccountAddress(address)) throw new ApiError(400, "INVALID_ADDRESS", "That is not a valid Concordium account address.");
    const hit = cache.get(address);
    if (hit && Date.now() - hit.at < 20_000) { res.json(hit.body); return; }
    const owned = await registry.call("agents_by_owner", { owner_account: address, network: "testnet" }).catch(() => null);
    const list = owned && !owned.isError && typeof owned.value === "object" && owned.value !== null ? (owned.value as { agents?: unknown }).agents : undefined;
    if (!Array.isArray(list)) throw new ApiError(502, "REGISTRY_UNAVAILABLE", "The Concordium agent registry could not be reached. Try again in a moment.");
    const agents: AccountAgent[] = [];
    for (const raw of list.slice(0, 10) as Record<string, unknown>[]) {
      const tokenId = Number(raw.token_id);
      if (!Number.isSafeInteger(tokenId) || tokenId < 0) continue;
      const tokenAddress = encodeTokenAddress({ contractIndex: TESTNET_REGISTRY.index, contractSubindex: TESTNET_REGISTRY.subindex, tokenId: BigInt(tokenId) });
      let badgeValid: boolean | null = null; let badgeIssues: string[] = [];
      try {
        const b = await fetchImpl(BADGE_URL + tokenAddress, { signal: AbortSignal.timeout(8000) });
        if (b.ok) {
          const j = (await b.json()) as { badge_valid?: boolean; issues?: { message?: string }[] };
          badgeValid = j.badge_valid === true; badgeIssues = (j.issues ?? []).map((i) => String(i.message ?? "")).filter(Boolean).slice(0, 5);
        }
      } catch { /* the registry's badge check is unavailable: shown as "not checked", never as valid */ }
      agents.push({ tokenId, tokenAddress, status: String(raw.status ?? "unknown"), registeredAt: typeof raw.registered_at === "string" ? raw.registered_at : null, ownerIsThisAccount: raw.owner_account === address, badgeValid, badgeIssues });
    }
    const body: AccountCheck = {
      network: "testnet", registry: "12802,0", address, source: "Concordium testnet agent registry, read live", checkedAt: new Date().toISOString(), agents,
      note: "This reads public registry data for the address. Connecting a wallet shares the address; it does not prove who controls it. Verification here means identity checks only: not quality, solvency or endorsement.",
    };
    cache.set(address, { at: Date.now(), body });
    if (cache.size > 200) cache.clear();
    res.json(body);
  });
  return r;
}
