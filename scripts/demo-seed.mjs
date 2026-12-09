// Sets up a SAMPLE scene in a RUNNING local demo stack (API + web + dev database, SUPPLYPIPER_MODE=demo, DEV_INBOX=true) so a demo recording can start at the
// interesting part: one buyer request published to two suppliers who have each sent a quote, ready to compare and approve.
// Everything created is clearly labelled "(sample)": invented organisations, invented prices, local database only. It is not real market data.
// Run: node scripts/demo-seed.mjs        Writes sign-in details to .demo/credentials.txt (git-ignored); nothing secret is printed.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { Api, DAY, PW, iso, unique, verifiedUser } from "../tests/e2e/lib.mjs";

const env = await new Api().call("GET", "/environment");
assert.equal(env.status, 200, "the API is not reachable through the web server: start `npm run dev:api` and `npm run dev:web` first");
assert.equal(env.body.mode, "demo", `refusing to seed a ${env.body.mode} environment: sample data belongs in demo mode only`);
assert.equal(env.body.devInbox, true, "the development inbox must be on (DEV_INBOX=true) so sample accounts can be verified");

async function actor(label, orgName, capability) {
  const { a, email } = await verifiedUser(label);
  await a.login(email);
  const created = await a.call("POST", "/orgs", { name: orgName, capabilities: [capability] });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return { a, email, org: created.body.id };
}
async function supplier(label, name, unitPrice) {
  const s = await actor(label, name, "supplier");
  assert.equal((await s.a.call("PUT", `/orgs/${s.org}/supplier-profile`, { category: "palm_oil", areaCode: "lagos-mainland" })).status, 200);
  const product = (await s.a.call("POST", `/orgs/${s.org}/products`, { name: "Palm oil 25L (sample)", category: "palm_oil", unit: "L", priceBasis: "per litre, ex-delivery", unitPrice })).body;
  assert.equal((await s.a.call("POST", `/orgs/${s.org}/products/${product.id}/inventory`, { available: "500" })).status, 201);
  return { ...s, productId: product.id };
}

const buyer = await actor("demo-buyer", "Demo Kitchen (sample)", "buyer");
const s1 = await supplier("demo-supplier-a", "Demo Palm Oil Traders (sample)", "2500.00");
const s2 = await supplier("demo-supplier-b", "Demo Oils Ltd (sample)", "2300.00");

const rq = await buyer.a.call("POST", `/orgs/${buyer.org}/requests`, {
  category: "palm_oil", quantity: "40", unit: "L", budget: "120000.00", currency: "NGN", deliverBy: iso(4 * DAY), deliverTz: "Africa/Lagos",
  destinationArea: "lagos-mainland", destinationAddress: "Sample address, Ikeja (not a real location)", allowManualLane: true,
});
assert.equal(rq.status, 201, JSON.stringify(rq.body));
const pub = await buyer.a.call("POST", `/orgs/${buyer.org}/requests/${rq.body.id}/publish`, { supplierOrgIds: [s1.org, s2.org], responseDeadline: iso(2 * DAY), confirmShare: true });
assert.equal(pub.status, 200, JSON.stringify(pub.body));

const quote = (s, o) => s.a.call("POST", `/orgs/${s.org}/requests/${rq.body.id}/quotes`, {
  productId: s.productId, category: "palm_oil", offeredQuantity: "40", offeredUnit: "L", priceUnit: "L", submit: true, deliversToArea: true, deliveryTz: "Africa/Lagos",
  validUntil: iso(3 * DAY), ...o,
});
// A trade-off to look at: A is faster but costs more once delivery is counted; B has the lower goods price, but a higher delivery charge and a later date.
const q1 = await quote(s1, { unitPrice: "2500.00", goodsTotal: "100000.00", charges: [{ kind: "delivery", label: "Delivery", amount: "5000.00", mandatory: true }, { kind: "tax", label: "VAT", amount: "0.00", mandatory: true }], deliveryPromisedBy: iso(2 * DAY), paymentTerms: "Pay on delivery" });
const q2 = await quote(s2, { unitPrice: "2300.00", goodsTotal: "92000.00", charges: [{ kind: "delivery", label: "Delivery", amount: "9500.00", mandatory: true }, { kind: "tax", label: "VAT", amount: "0.00", mandatory: true }], deliveryPromisedBy: iso(3.5 * DAY), paymentTerms: "50% upfront, 50% on delivery" });
assert.equal(q1.status, 201, JSON.stringify(q1.body)); assert.equal(q2.status, 201, JSON.stringify(q2.body));

mkdirSync(".demo", { recursive: true });
writeFileSync(".demo/credentials.txt", [
  "SAMPLE accounts in the LOCAL demo database only (created " + new Date().toISOString() + "). Not real people or businesses.",
  `Password for all three: ${PW}`,
  `Buyer:      ${buyer.email}   (Demo Kitchen (sample))`,
  `Supplier A: ${s1.email}   (Demo Palm Oil Traders (sample))`,
  `Supplier B: ${s2.email}   (Demo Oils Ltd (sample))`,
  `Request id: ${rq.body.id}`,
  "Open http://localhost:5173/login, sign in as the buyer, open the request, compare the two quotes and approve one.",
].join("\n") + "\n");
console.log("Sample scene ready. Sign-in details: .demo/credentials.txt (git-ignored). Request id:", rq.body.id);
