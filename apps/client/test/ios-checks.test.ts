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

it("gives the flows of the switch the server of today's app and the restore token", async () => {
  const [backendPort, expoPort, todaysPort] = [
    await portAnswering(),
    await portAnswering(),
    await portAnswering(),
  ];
  const servers = {
    EXPO_PUBLIC_BACKEND_URL: `http://localhost:${backendPort}`,
    RCT_METRO_PORT: String(expoPort),
    TODAYS_METRO_PORT: String(todaysPort),
  };

  const ran = await runChecks({ ...servers, RESTORE_TOKEN: "local" }, ["ios-checks/switch"]);
  const withoutToken = await runChecks({ ...servers, RESTORE_TOKEN: "" }, ["ios-checks/switch"]);

  expect(ran.said).toContain(`maestro given TODAYS_EXPO_SERVER=http://localhost:${todaysPort}\n`);
  expect(ran.said).toContain("maestro given RESTORE_TOKEN=local\n");
  expect(ran.exitCode).toBe(0);
  expect(withoutToken.said).toContain("RESTORE_TOKEN isn't set");
  expect(withoutToken.said).not.toContain("maestro given");
  expect(withoutToken.exitCode).toBe(1);
});

it("needs today's app's server only for the flows of the switch", async () => {
  const env = {
    EXPO_PUBLIC_BACKEND_URL: `http://localhost:${await portAnswering()}`,
    RCT_METRO_PORT: String(await portAnswering()),
    TODAYS_METRO_PORT: String(await portNobodyAnswers()),
    RESTORE_TOKEN: "local",
  };

  expect((await runChecks(env, ["ios-checks/documents"])).exitCode).toBe(0);
  const { exitCode, said } = await runChecks(env, ["ios-checks/switch"]);

  expect(said).toContain("Expo's development server for today's app doesn't answer at");
  expect(exitCode).toBe(1);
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
