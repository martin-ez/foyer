// Writes the command into a folder of static files, after the web app's export: `cli/package.tar`, a
// tar without its end, which the Worker completes with the household's address, for npm to install.
// Leaves one that's the same untouched, since a local backend restarts when a file it serves changes.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tarEntry } from "../src/tar.ts";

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

const packed = path.join(folder, "cli", "package.tar");
const tar = Buffer.concat(
  files.map(([name, text]) => tarEntry(`package/${name}`, Buffer.from(text))),
);
if (!existsSync(packed) || !tar.equals(readFileSync(packed))) {
  mkdirSync(path.dirname(packed), { recursive: true });
  writeFileSync(packed, tar);
}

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
