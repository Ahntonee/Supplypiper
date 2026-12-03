// Builds the API, the email worker and the worker's operator CLI into plain JavaScript under dist/server, so a deployment does not run TypeScript
// through tsx. Our own workspace packages (@supplypiper/*, shipped as TypeScript source) are bundled in; every third-party package stays external and
// is loaded from node_modules at run time (so `npm ci --omit=dev` plus the generated Prisma client is enough to run it).
// Run: npm run build:server      Output: dist/server/{api,worker,worker-admin}.js, each starts with `node dist/server/<name>.js`
import { build } from "esbuild";
import { mkdirSync, rmSync, statSync } from "node:fs";

rmSync("dist/server", { recursive: true, force: true });
mkdirSync("dist/server", { recursive: true });

/** Third-party imports (anything that is not a relative path, an absolute path or one of our workspace packages) are left for node to resolve. */
const externalThirdParty = {
  name: "external-third-party",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith("@supplypiper/") || /^[A-Za-z]:[\\/]/.test(args.path)) return undefined;
      return { path: args.path, external: true };
    });
  },
};

const entries = { api: "apps/api/src/server.ts", worker: "apps/worker/src/worker.ts", "worker-admin": "apps/worker/src/admin.ts" };
await build({
  entryPoints: entries, outdir: "dist/server", entryNames: "[name]", outExtension: { ".js": ".js" },
  bundle: true, platform: "node", format: "esm", target: "node20", sourcemap: true, logLevel: "info",
  plugins: [externalThirdParty],
  // Bundled CommonJS-style requires of Node built-ins inside ESM output need a real `require`.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
for (const name of Object.keys(entries)) console.log(`built dist/server/${name}.js (${Math.round(statSync(`dist/server/${name}.js`).size / 1024)} KiB)`);
