// Creates the SAMPLE accounts and one sample request for the PUBLIC demo site, once, against a running demo-mode API. Safe to run on every start: it does nothing if the sample buyer can already sign in.
// It talks to the API over loopback (the development inbox only answers loopback callers, which is how sample accounts get verified without an email provider).
// Env: DEMO_LOGIN_PASSWORD (required, same value the API publishes on the sign-in page), PORT (default 4000), BOOTSTRAP_URL (default http://127.0.0.1:$PORT).
// Everything created is labelled "(sample)", invented, and lives only in this demo database. Nothing here is real market data.
import assert from "node:assert/strict";

const PORT = process.env.PORT ?? "4000";
const BASE = process.env.BOOTSTRAP_URL ?? `http://127.0.0.1:${PORT}`;
const PW = process.env.DEMO_LOGIN_PASSWORD ?? "";
if (PW.length < 12) { console.error("DEMO_LOGIN_PASSWORD (12+ characters) is required."); process.exit(2); }
const ACCOUNTS = { buyer: "demo-buyer@supplypiper.com", a: "demo-supplier-a@supplypiper.com", b: "demo-supplier-b@supplypiper.com" }; // keep in step with apps/api/src/demoAccounts.ts
const DAY = 864e5; const iso = (ms) => new Date(Date.now() + ms).toISOString();

class Api {
  cookie = ""; csrf = "";
  async call(method, path, body) {
    const res = await fetch(`${BASE}/api/v1${path}`, { method, headers: { "content-type": "application/json", ...(this.cookie ? { cookie: this.cookie } : {}), ...(this.csrf ? { "x-csrf-token": this.csrf } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get("set-cookie");
    if (set?.startsWith("sp_session=") && !set.includes("sp_session=;")) this.cookie = set.split(";")[0];
    const t = await res.text();
    return { status: res.status, body: t ? JSON.parse(t) : null };
  }
  async login(email) { const l = await this.call("POST", "/auth/login", { email, password: PW }); if (l.status === 200) this.csrf = l.body.csrfToken; return l.status; }
}

async function waitForApi() {
  for (let i = 0; i < 90; i++) { try { const r = await fetch(`${BASE}/ready`); if (r.ok) return; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error("the API did not become ready in 90 seconds");
}
await waitForApi();
const env = await new Api().call("GET", "/environment");
assert.equal(env.body.mode, "demo", `refusing to seed a ${env.body.mode} environment: sample data belongs in demo mode only`);
assert.equal(env.body.devInbox, true, "DEV_INBOX=true is needed so sample accounts can be verified");

if ((await new Api().login(ACCOUNTS.buyer)) === 200) { console.log("Demo accounts already exist; nothing to do."); process.exit(0); }

async function actor(email, displayName, orgName, capability) {
  const a = new Api();
  const reg = await a.call("POST", "/auth/register", { email, password: PW, displayName });
  assert.ok(reg.status < 300, `register ${email}: ${reg.status} ${JSON.stringify(reg.body)}`);
  const inbox = await a.call("GET", `/dev/inbox?to=${encodeURIComponent(email)}`);
  assert.equal((await a.call("POST", "/auth/verify-email", { token: inbox.body.emails[0].data.token })).status, 200);
  assert.equal(await a.login(email), 200);
  const org = await a.call("POST", "/orgs", { name: orgName, capabilities: [capability] });
  assert.equal(org.status, 201, JSON.stringify(org.body));
  return { a, org: org.body.id };
}
async function supplier(email, displayName, name, unitPrice) {
  const s = await actor(email, displayName, name, "supplier");
  assert.equal((await s.a.call("PUT", `/orgs/${s.org}/supplier-profile`, { category: "palm_oil", areaCode: "lagos-mainland" })).status, 200);
  const product = (await s.a.call("POST", `/orgs/${s.org}/products`, { name: "Palm oil 25L (sample)", category: "palm_oil", unit: "L", priceBasis: "per litre, ex-delivery", unitPrice })).body;
  assert.equal((await s.a.call("POST", `/orgs/${s.org}/products/${product.id}/inventory`, { available: "500" })).status, 201);
  return { ...s, productId: product.id };
}

const buyer = await actor(ACCOUNTS.buyer, "Demo buyer", "Demo Kitchen (sample)", "buyer");
const s1 = await supplier(ACCOUNTS.a, "Demo supplier A", "Demo Palm Oil Traders (sample)", "2500.00");
const s2 = await supplier(ACCOUNTS.b, "Demo supplier B", "Demo Oils Ltd (sample)", "2300.00");
const rq = await buyer.a.call("POST", `/orgs/${buyer.org}/requests`, {
  category: "palm_oil", quantity: "40", unit: "L", budget: "120000.00", currency: "NGN", deliverBy: iso(30 * DAY), deliverTz: "Africa/Lagos",
  destinationArea: "lagos-mainland", destinationAddress: "Sample address, Ikeja (not a real location)", allowManualLane: true,
});
assert.equal(rq.status, 201, JSON.stringify(rq.body));
const pub = await buyer.a.call("POST", `/orgs/${buyer.org}/requests/${rq.body.id}/publish`, { supplierOrgIds: [s1.org, s2.org], responseDeadline: iso(14 * DAY), confirmShare: true });
assert.equal(pub.status, 200, JSON.stringify(pub.body));
const quote = (s, o) => s.a.call("POST", `/orgs/${s.org}/requests/${rq.body.id}/quotes`, { productId: s.productId, category: "palm_oil", offeredQuantity: "40", offeredUnit: "L", priceUnit: "L", submit: true, deliversToArea: true, deliveryTz: "Africa/Lagos", validUntil: iso(20 * DAY), ...o });
const q1 = await quote(s1, { unitPrice: "2500.00", goodsTotal: "100000.00", charges: [{ kind: "delivery", label: "Delivery", amount: "5000.00", mandatory: true }, { kind: "tax", label: "VAT", amount: "0.00", mandatory: true }], deliveryPromisedBy: iso(2 * DAY), paymentTerms: "Pay on delivery" });
const q2 = await quote(s2, { unitPrice: "2300.00", goodsTotal: "92000.00", charges: [{ kind: "delivery", label: "Delivery", amount: "9500.00", mandatory: true }, { kind: "tax", label: "VAT", amount: "0.00", mandatory: true }], deliveryPromisedBy: iso(3.5 * DAY), paymentTerms: "50% upfront, 50% on delivery" });
assert.equal(q1.status, 201, JSON.stringify(q1.body)); assert.equal(q2.status, 201, JSON.stringify(q2.body));
console.log("Demo accounts and one sample request created.");
