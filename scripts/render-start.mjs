// Start command for the PUBLIC DEMO on Render (one service: site + API). Applies migrations, starts the API, then creates the sample accounts once.
// Demo mode only. It refuses to run in any other mode so it cannot seed a real environment.
import { spawn, spawnSync } from "node:child_process";

if (process.env.SUPPLYPIPER_MODE !== "demo") { console.error("render-start is for the demo only: SUPPLYPIPER_MODE must be demo."); process.exit(2); }
// The public demo's sample password is deliberately public (it is shown on the sign-in page and opens invented sample data only), so it is fixed here rather than depending on a dashboard setting.
process.env.DEMO_LOGIN_PASSWORD = "Demo@supplypiper";
const migrate = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", "prisma/schema.prisma"], { stdio: "inherit", env: process.env });
if (migrate.status !== 0) { console.error("Database migration failed; not starting."); process.exit(1); }

const api = spawn(process.execPath, ["dist/server/api.js"], { stdio: "inherit", env: process.env });
api.on("exit", (code) => process.exit(code ?? 1));
const boot = spawn(process.execPath, ["scripts/demo-bootstrap.mjs"], { stdio: "inherit", env: process.env });
boot.on("exit", (code) => { if (code !== 0) console.error("Sample-data bootstrap failed (exit " + code + "). The site still runs; see the log above."); });
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { api.kill(sig); boot.kill(sig); });
