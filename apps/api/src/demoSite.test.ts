import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";

const base = { DATABASE_URL: "postgresql://u:p@db.internal:5432/x" };
const demo = { ...base, SUPPLYPIPER_MODE: "demo", VERIFICATION_ADAPTER: "mock" };

describe("public demo sign-in password", () => {
  it("is allowed only in demo mode and must be long enough", () => {
    expect(loadConfig({ ...demo, DEMO_LOGIN_PASSWORD: "a-long-demo-password" }).demoLoginPassword).toBe("a-long-demo-password");
    expect(() => loadConfig({ ...base, SUPPLYPIPER_MODE: "testnet", DEMO_LOGIN_PASSWORD: "a-long-demo-password" })).toThrow(/only allowed in demo mode/);
    expect(() => loadConfig({ ...base, SUPPLYPIPER_MODE: "production", DEMO_LOGIN_PASSWORD: "a-long-demo-password" })).toThrow(/only allowed in demo mode/);
    expect(() => loadConfig({ ...demo, DEMO_LOGIN_PASSWORD: "short" })).toThrow(/at least 12/);
  });
});

describe("serving the built site from the API", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sp-web-"));
  mkdirSync(path.join(dir, "assets"));
  writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>SupplyPiper site</title>");
  writeFileSync(path.join(dir, "assets", "app.js"), "console.log(1)");
  writeFileSync(path.join(dir, "assets", "app.js.map"), "{}");
  const withPassword = loadConfig({ ...demo, DEMO_LOGIN_PASSWORD: "a-long-demo-password" });
  const server = createApp({ config: withPassword, checkReady: async () => true, webRoot: dir }).listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const plain = createApp({ config: loadConfig(demo), checkReady: async () => true }).listen(0);
  const plainUrl = `http://127.0.0.1:${(plain.address() as AddressInfo).port}`;
  afterAll(() => { server.close(); plain.close(); });

  it("serves the page at the root and for deep links, but not API or health paths", async () => {
    expect(await (await fetch(`${url}/`)).text()).toContain("SupplyPiper site");
    expect(await (await fetch(`${url}/app/requests/abc`)).text()).toContain("SupplyPiper site");
    expect((await fetch(`${url}/health`)).headers.get("content-type")).toMatch(/json/);
    const missingApi = await fetch(`${url}/api/v1/nope`);
    expect(missingApi.headers.get("content-type")).toMatch(/json/);
  });
  it("serves assets but never source maps", async () => {
    expect((await fetch(`${url}/assets/app.js`)).status).toBe(200);
    expect((await fetch(`${url}/assets/app.js.map`)).status).toBe(404);
  });
  it("without a web root, serves no site", async () => {
    expect((await fetch(`${plainUrl}/`)).status).toBe(404);
  });
  it("publishes the sample accounts only when a demo password is configured", async () => {
    const on = (await (await fetch(`${url}/api/v1/environment`)).json()) as { demoAccounts: { password: string; accounts: { email: string }[] } | null };
    expect(on.demoAccounts?.accounts.map((a) => a.email)).toEqual(["demo-buyer@supplypiper.com", "demo-supplier-a@supplypiper.com", "demo-supplier-b@supplypiper.com"]);
    const off = (await (await fetch(`${plainUrl}/api/v1/environment`)).json()) as { demoAccounts: unknown };
    expect(off.demoAccounts).toBeNull();
  });
});
