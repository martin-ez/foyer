import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";

const script = path.join(import.meta.dirname, "dev.mjs");
const printArguments = `printf '%s\\n' "$@"`;

const folders = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
});

function startDev({ devVars, wrangler, args = [] }) {
  const server = mkdtempSync(path.join(tmpdir(), "foyer-dev-"));
  folders.push(server);
  mkdirSync(path.join(server, "scripts"));
  mkdirSync(path.join(server, "bin"));
  copyFileSync(script, path.join(server, "scripts/dev.mjs"));
  if (devVars) writeFileSync(path.join(server, ".dev.vars"), devVars.join("\n"));
  if (wrangler) {
    writeFileSync(path.join(server, "bin/wrangler"), `#!/bin/sh\n${wrangler}\n`, { mode: 0o755 });
  }
  const dev = spawn(process.execPath, [path.join(server, "scripts/dev.mjs"), ...args], {
    env: { PATH: `${path.join(server, "bin")}:/usr/bin:/bin` },
  });
  const printed = { output: "", errors: "" };
  dev.stdout.on("data", (text) => {
    printed.output += text;
  });
  dev.stderr.on("data", (text) => {
    printed.errors += text;
  });
  const finished = new Promise((resolve) => {
    dev.on("close", (status) => resolve({ status, ...printed }));
  });
  return { dev, printed, finished };
}

async function argumentsGivenToWrangler(options) {
  const { output } = await startDev({ ...options, wrangler: printArguments }).finished;
  return output.trimEnd().split("\n");
}

it("gives Wrangler the optional secrets that .dev.vars sets, before the caller's own arguments", async () => {
  const given = await argumentsGivenToWrangler({
    devVars: [
      "CLOUDFLARE_ANALYTICS_TOKEN=analytics-token",
      "CLOUDFLARE_ACCOUNT_ID=account-id",
      'RESTORE_TOKEN="restore+token/with:signs="',
    ],
    args: ["--port", "8788", "--var", "RESTORE_TOKEN:"],
  });
  expect(given).toEqual([
    "dev",
    "--local",
    "--var",
    "CLOUDFLARE_ANALYTICS_TOKEN:analytics-token",
    "--var",
    "CLOUDFLARE_ACCOUNT_ID:account-id",
    "--var",
    "RESTORE_TOKEN:restore+token/with:signs=",
    "--port",
    "8788",
    "--var",
    "RESTORE_TOKEN:",
  ]);
});

it("leaves out the optional secrets that are empty, and the lines Wrangler reads by itself", async () => {
  const given = await argumentsGivenToWrangler({
    devVars: ["GOOGLE_CLIENT_SECRET=google-secret", "DEV_SIGN_IN=1", "RESTORE_TOKEN="],
  });
  expect(given).toEqual(["dev", "--local"]);
});

it("starts Wrangler without a .dev.vars", async () => {
  expect(await argumentsGivenToWrangler({ args: ["--port", "8788"] })).toEqual([
    "dev",
    "--local",
    "--port",
    "8788",
  ]);
});

it("ends with Wrangler's exit code", async () => {
  expect(await startDev({ wrangler: "exit 3" }).finished).toMatchObject({ status: 3 });
});

it.each(["SIGINT", "SIGTERM"])("lets Wrangler stop by itself on %s", async (signal) => {
  const { dev, printed, finished } = startDev({
    wrangler: `trap 'echo stopped; exit 0' INT TERM; echo ready; sleep 4 >/dev/null 2>&1 & wait`,
  });
  await expect.poll(() => printed.output).toContain("ready");
  dev.kill(signal);
  expect(await finished).toMatchObject({ status: 0, output: "ready\nstopped\n" });
});

it("fails when Wrangler isn't installed", async () => {
  const { status, errors } = await startDev({}).finished;
  expect(status).toBe(1);
  expect(errors).toContain("Wrangler didn't run");
});
