/** Sample accounts for the PUBLIC demo site only. Fixed addresses on the reserved .test domain; the shared password comes from DEMO_LOGIN_PASSWORD. scripts/demo-bootstrap.mjs creates the same ones. */
export const DEMO_ACCOUNTS = [
  { role: "Buyer", email: "demo-buyer@supplypiper.com", org: "Demo Kitchen (sample)" },
  { role: "Supplier A", email: "demo-supplier-a@supplypiper.com", org: "Demo Palm Oil Traders (sample)" },
  { role: "Supplier B", email: "demo-supplier-b@supplypiper.com", org: "Demo Oils Ltd (sample)" },
] as const;
