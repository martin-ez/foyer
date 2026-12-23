import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = path.join(import.meta.dirname, "preview.mjs");

const wranglerThatDeploysNothing = `
case "$*" in
  *"secret list"*) echo '[{"name":"HOUSEHOLD_MEMBERS"},{"name":"GOOGLE_CLIENT_ID"},{"name":"GOOGLE_CLIENT_SECRET"}]' ;;
  "preview delete"*) ;;
  *) echo "Deploying with $*"; exit 1 ;;
esac`;

const folders = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
});

function deployedWith(...args) {
  const bin = mkdtempSync(path.join(tmpdir(), "foyer-preview-test-"));
  folders.push(bin);
  for (const [name, does] of [
    ["wrangler", wranglerThatDeploysNothing],
    ["pnpm", "exit 0"],
  ]) {
    writeFileSync(path.join(bin, name), `#!/bin/sh\n${does}\n`, { mode: 0o755 });
  }
  const { stdout } = spawnSync(process.execPath, [script, ...args], {
    env: { PATH: `${bin}:/usr/bin:/bin` },
    encoding: "utf8",
  });
  return stdout.split("\n").find((line) => line.startsWith("Deploying with"));
}

describe("the preview script", () => {
  it("tells a preview that it holds a copy when it loads one", () => {
    expect(deployedWith("--copy", "latest")).toContain("--var HOLDS_COPY:1");
    expect(deployedWith("--copy", "2026-12-06", "--convert")).toContain("--var HOLDS_COPY:1");
  });

  it("doesn't tell one that starts empty", () => {
    const deployed = deployedWith();

    expect(deployed).toContain("--name preview");
    expect(deployed).not.toContain("HOLDS_COPY");
  });
});
