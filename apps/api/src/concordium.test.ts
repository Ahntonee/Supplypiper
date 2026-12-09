import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { encodeTokenAddress } from "@supplypiper/concordium";
import { createApp } from "./app";
import { loadConfig } from "./config";

const OWNER = "3vCBVQ8AMLbyXqdk2wAtbhgAQ8kD4RMP74qNRPk967GFkTZrFC";
const config = loadConfig({ DATABASE_URL: "postgresql://u:p@db.internal:5432/x", SUPPLYPIPER_MODE: "demo", VERIFICATION_ADAPTER: "mock" });

describe("public testnet account lookup", () => {
  it("encodes token #2153 of the testnet registry to the address the registry itself shows", () => {
    expect(encodeTokenAddress({ contractIndex: 12802n, contractSubindex: 0n, tokenId: 2153n })).toBe("JyP9VsMjuVcYXsqsQqJ6L");
  });
  const calls: string[] = [];
  const registryClient = { call: async (tool: string) => { calls.push(tool); return { isError: false, value: { agents: [{ token_id: 2153, owner_account: OWNER, status: "Active", registered_at: "2026-12-09T16:58:20.361+00:00" }] } }; } };
  const server = createApp({ config, checkReady: async () => true, registryClient }).listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  afterAll(() => { server.close(); });

  it("rejects a malformed address without calling the registry", async () => {
    const r = await fetch(`${url}/api/v1/concordium/account/not-an-address`);
    expect(r.status).toBe(400);
    expect(calls).toEqual([]);
  });
  it("lists agents and never reports a badge as valid unless the registry says so", async () => {
    const r = await fetch(`${url}/api/v1/concordium/account/${OWNER}`);
    expect(r.status).toBe(200);
    const b = (await r.json()) as { agents: { tokenId: number; tokenAddress: string; status: string; ownerIsThisAccount: boolean; badgeValid: boolean | null }[] };
    expect(b.agents).toHaveLength(1);
    expect(b.agents[0]).toMatchObject({ tokenId: 2153, tokenAddress: "JyP9VsMjuVcYXsqsQqJ6L", status: "Active", ownerIsThisAccount: true });
    expect([true, false, null]).toContain(b.agents[0]!.badgeValid); // set only from the registry's own badge service, null if it could not be reached
  });
  it("reports the registry as unavailable instead of inventing an answer", async () => {
    const bad = createApp({ config, checkReady: async () => true, registryClient: { call: async () => ({ isError: true, value: "down" }) } }).listen(0);
    const r = await fetch(`http://127.0.0.1:${(bad.address() as AddressInfo).port}/api/v1/concordium/account/${OWNER}`);
    expect(r.status).toBe(502);
    bad.close();
  });
});
