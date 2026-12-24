// Writes the command into a folder of static files, as `cli/package.tar`: a tar without its end, to
// which the Worker adds the household's address and compresses, for npm to install. Run it after the
// web app's export: `node scripts/pack.mjs <folder>`.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tarEntry } from "../src/tar.ts";

// `npm update -g` looks for a newer version of every global package in npm's public registry, by its
// name, also of one installed from an address. The registry takes no new names with capitals.
const nameNobodyCanPublish = "Foyer";

const here = fileURLToPath(new URL("..", import.meta.url));

const folder = process.argv[2];
if (!folder) throw new Error("Name the folder to write to, such as ../client/dist");

const code = compiled();
const about = {
  name: nameNobodyCanPublish,
  description: "Foyer from the command line",
  type: "module",
  bin: { foyer: "main.js" },
  engines: { node: ">=22" },
};
const hash = createHash("sha256")
  .update(JSON.stringify([about, code]))
  .digest("hex");
const manifest = { ...about, version: `0.0.0-${hash.slice(0, 12)}` };
const files = [["package.json", `${JSON.stringify(manifest, null, 2)}\n`], ...code];

mkdirSync(path.join(folder, "cli"), { recursive: true });
writeFileSync(
  path.join(folder, "cli", "package.tar"),
  Buffer.concat(files.map(([name, text]) => tarEntry(`package/${name}`, Buffer.from(text)))),
);

/** @returns {[name: string, text: string][]} */
function compiled() {
  const out = mkdtempSync(path.join(tmpdir(), "foyer-cli-"));
  try {
    const tsc = path.join(here, "node_modules", ".bin", "tsc");
    execFileSync(tsc, ["-p", "tsconfig.pack.json", "--outDir", out], {
      cwd: here,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    return readdirSync(out)
      .sort()
      .map((name) => [name, readFileSync(path.join(out, name), "utf8")]);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
