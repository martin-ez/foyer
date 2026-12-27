import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const client = path.join(import.meta.dirname, "..");
const servers: Server[] = [];

/** Stops what answers at the ports of a test. */
export function stopAnswering() {
  for (const server of servers.splice(0)) server.close();
}

/** A port of this computer where something answers. */
export async function portAnswering(): Promise<number> {
  const server = createServer((_, response) => response.end());
  servers.push(server);
  await new Promise<void>((listening) => server.listen(0, "localhost", listening));
  return (server.address() as AddressInfo).port;
}

/** A port of this computer where nothing answers. */
export async function portNobodyAnswers(): Promise<number> {
  const port = await portAnswering();
  await new Promise((closed) => servers.pop()?.close(closed));
  return port;
}

/** Runs a script of the app's in a folder of its own, with `programs` in place of those it calls,
 *  each a shell script by its name. */
export async function runWithPrograms(
  script: string,
  programs: Record<string, string>,
  env: Record<string, string>,
  args: string[] = [],
): Promise<{ exitCode: unknown; said: string }> {
  const copy = mkdtempSync(path.join(tmpdir(), "pretend-programs-"));
  const folder = path.join(copy, "programs");
  mkdirSync(folder);
  mkdirSync(path.dirname(path.join(copy, script)), { recursive: true });
  cpSync(path.join(client, script), path.join(copy, script));
  for (const [name, does] of Object.entries(programs)) {
    writeFileSync(path.join(folder, name), `#!/bin/sh\n${does}\n`, { mode: 0o755 });
  }
  const run = spawn("sh", [path.join(copy, script), ...args], {
    env: { NODE_ENV: "test", PATH: `${folder}:${process.env.PATH ?? ""}`, ...env },
  });
  let said = "";
  for (const stream of [run.stdout, run.stderr]) {
    stream.on("data", (text) => {
      said += text;
    });
  }
  const exitCode = await new Promise((exited) => run.on("close", exited));
  return { exitCode, said };
}
