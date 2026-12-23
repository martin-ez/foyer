// Deploys this checkout to the preview, in place of the one there. It starts with empty data, or
// with `--copy <date>` or `--copy latest`, with one of the household's weekly copies. With `--convert`
// too, that copy is also converted into the new app's store.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { unstable_readConfig } from "wrangler";

const server = fileURLToPath(new URL("..", import.meta.url));
const previewNotFound = "[code: 10025]";
const answersWithin = 2 * 60 * 1000;

const { values } = parseArgs({
  options: { copy: { type: "string" }, convert: { type: "boolean" } },
});
if (values.convert && values.copy === undefined) {
  fail("Say which copy to convert, such as --copy latest --convert.");
}

checkSecrets();
run("pnpm", ["--filter", "@foyer/shared", "generate"]);
run("pnpm", ["--filter", "@foyer/client", "export-web"]);
deletePreview();
const restoreToken = values.copy === undefined ? null : randomBytes(32).toString("base64url");
const address = deploy(restoreToken);
if (restoreToken) {
  await untilItAnswers(address);
  const preview = { FOYER_BACKEND_URL: address, RESTORE_TOKEN: restoreToken };
  run("node", ["scripts/restore.mjs", "--copy", values.copy, "--yes"], preview);
  if (values.convert) run("node", ["scripts/convert.mjs", "--yes", "--allow-failed"], preview);
}
console.log(`The preview is at ${address}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `address=${address}\n`);

function checkSecrets() {
  const { secrets } = unstable_readConfig({ config: join(server, "wrangler.jsonc") });
  const listed = wrangler(["preview", "base-config", "secret", "list", "--json"]);
  if (listed.status !== 0) fail(`${listed.output}\nThe previews' secrets can't be listed.`);
  const set = new Set(JSON.parse(listed.stdout).map(({ name }) => name));
  const missing = (secrets?.required ?? []).filter((name) => !set.has(name));
  if (missing.length === 0) return;
  fail(
    [
      `The previews' base configuration is missing ${missing.join(" and ")}. Set each with:`,
      ...missing.map(
        (name) =>
          `  pnpm --filter @foyer/server exec wrangler preview base-config secret put ${name}`,
      ),
      "Nothing was deployed, and any preview is still there.",
    ].join("\n"),
  );
}

function deletePreview() {
  const deleted = wrangler(["preview", "delete", "--name", "preview", "--skip-confirmation"]);
  if (deleted.status === 0 || deleted.output.includes(previewNotFound)) return;
  fail(
    `${deleted.output}\nThe old preview can't be deleted, so nothing was deployed over its data.`,
  );
}

function deploy(token) {
  const folder = mkdtempSync(join(tmpdir(), "foyer-preview-"));
  const secrets = join(folder, "secrets.json");
  const args = ["preview", "--name", "preview"];
  if (token) {
    writeFileSync(secrets, JSON.stringify({ RESTORE_TOKEN: token }), { mode: 0o600 });
    args.push("--secrets-file", secrets);
  }
  const deployed = wrangler(args);
  rmSync(folder, { recursive: true });
  console.log(deployed.output);
  const [found] = deployed.output.match(/https:\/\/preview-foyer\.[a-z0-9-]+\.workers\.dev/) ?? [];
  if (deployed.status !== 0) fail("The preview wasn't deployed, and the old one is gone.");
  return found ?? fail("Wrangler deployed the preview without saying its address.");
}

async function untilItAnswers(url) {
  const deadline = Date.now() + answersWithin;
  for (;;) {
    const status = await fetch(`${url}/restore`).then(
      (response) => response.status,
      (error) => error.message,
    );
    if (status === 405) return;
    if (Date.now() > deadline) fail(`The preview doesn't answer yet at ${url}: ${status}`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

function wrangler(args) {
  const { status, stdout, stderr, error } = spawnSync("wrangler", args, {
    cwd: server,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    encoding: "utf8",
    stdio: ["inherit", "pipe", "pipe"],
  });
  if (error) fail(`Wrangler didn't run: ${error.message}`);
  return { status, stdout, output: `${stdout}${stderr}`.trim() };
}

function run(command, args, env = {}) {
  const { status, error } = spawnSync(command, args, {
    cwd: server,
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  if (error) fail(`${command} didn't run: ${error.message}`);
  if (status !== 0) process.exit(status ?? 1);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
