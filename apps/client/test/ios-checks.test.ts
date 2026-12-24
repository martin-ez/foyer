import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";

const client = path.join(import.meta.dirname, "..");
const servers: Server[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function portAnswering(): Promise<number> {
  const server = createServer((_, response) => response.end());
  servers.push(server);
  await new Promise<void>((listening) => server.listen(0, "localhost", listening));
  return (server.address() as AddressInfo).port;
}

async function portNobodyAnswers(): Promise<number> {
  const port = await portAnswering();
  await new Promise((closed) => servers.pop()?.close(closed));
  return port;
}

async function runChecks(env: Record<string, string>, args: string[] = []) {
  const copy = mkdtempSync(path.join(tmpdir(), "ios-checks-"));
  const programs = path.join(copy, "programs");
  mkdirSync(path.join(copy, "ios-checks"));
  mkdirSync(programs);
  cpSync(path.join(client, "ios-checks/run.sh"), path.join(copy, "ios-checks/run.sh"));
  const program = (name: string, script: string) =>
    writeFileSync(path.join(programs, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  program("xcrun", 'echo "iPad Pro 11-inch (0A1B2C3D-0000-0000-0000-000000000000) (Booted)"');
  program("maestro", 'mkdir -p ios-checks/results && printf "maestro given %s\\n" "$@"');
  const run = spawn("sh", [path.join(copy, "ios-checks/run.sh"), ...args], {
    env: { NODE_ENV: "test", PATH: `${programs}:${process.env.PATH ?? ""}`, ...env },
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

it("runs the flows against the backend and Expo's server its variables name", async () => {
  const backend = `http://localhost:${await portAnswering()}`;
  const expoPort = String(await portAnswering());
  const { exitCode, said } = await runChecks(
    { EXPO_PUBLIC_BACKEND_URL: backend, RCT_METRO_PORT: expoPort },
    ["ios-checks/smoke.yaml"],
  );
  expect(said).toContain(`maestro given BACKEND=${backend}\n`);
  expect(said).toContain(`maestro given EXPO_SERVER=http://localhost:${expoPort}\n`);
  expect(said).toContain("maestro given ios-checks/smoke.yaml\n");
  expect(exitCode).toBe(0);
});

it("runs all the flows when none is named", async () => {
  const { exitCode, said } = await runChecks({
    EXPO_PUBLIC_BACKEND_URL: `http://localhost:${await portAnswering()}`,
    RCT_METRO_PORT: String(await portAnswering()),
  });

  expect(said).toContain("maestro given ios-checks/documents\n");
  expect(exitCode).toBe(0);
});

it("stops, saying where, when the backend doesn't answer", async () => {
  const backend = `http://localhost:${await portNobodyAnswers()}`;
  const expoPort = String(await portAnswering());
  const { exitCode, said } = await runChecks({
    EXPO_PUBLIC_BACKEND_URL: backend,
    RCT_METRO_PORT: expoPort,
  });
  expect(said).toContain(`The local backend doesn't answer at ${backend}.`);
  expect(said).not.toContain("maestro given");
  expect(exitCode).toBe(1);
});

it("stops, saying where, when Expo's server doesn't answer", async () => {
  const backend = `http://localhost:${await portAnswering()}`;
  const expoPort = String(await portNobodyAnswers());
  const { exitCode, said } = await runChecks({
    EXPO_PUBLIC_BACKEND_URL: backend,
    RCT_METRO_PORT: expoPort,
  });
  expect(said).toContain(
    `Expo's development server doesn't answer at http://localhost:${expoPort}.`,
  );
  expect(said).not.toContain("maestro given");
  expect(exitCode).toBe(1);
});
