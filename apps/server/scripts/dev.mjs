// Runs the local backend with `wrangler dev`, `--local` so it needs no Cloudflare login, and its
// arguments. Wrangler ignores the optional secrets in .dev.vars, as wrangler.jsonc lists only those
// a deploy requires, so this passes them, before the arguments so that a caller's own values win.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const optionalSecrets = ["CLOUDFLARE_ANALYTICS_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "RESTORE_TOKEN"];

const devVars = fileURLToPath(new URL("../.dev.vars", import.meta.url));
const settings = existsSync(devVars) ? parseEnv(readFileSync(devVars, "utf8")) : {};
const secrets = optionalSecrets
  .filter((name) => settings[name])
  .flatMap((name) => ["--var", `${name}:${settings[name]}`]);

const wrangler = spawn("wrangler", ["dev", "--local", ...secrets, ...process.argv.slice(2)], {
  stdio: "inherit",
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => wrangler.kill(signal));
wrangler.on("error", (error) => {
  console.error(`Wrangler didn't run: ${error.message}`);
  process.exit(1);
});
wrangler.on("exit", (code) => process.exit(code ?? 1));
