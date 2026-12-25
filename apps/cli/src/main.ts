#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { homedir, hostname } from "node:os";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import { setTimeout as sleep } from "node:timers/promises";
import { asJpeg } from "./jpeg-maker.ts";
import { run } from "./run.ts";
import type { Kept, Surroundings } from "./surroundings.ts";

const { env, platform } = process;

if (goesThroughProxy() && !env.NODE_USE_ENV_PROXY) {
  if (http.setGlobalProxyFromEnv) http.setGlobalProxyFromEnv();
  else process.exit(runAgainThroughProxy());
}

process.exitCode = await run(process.argv.slice(2), await thisComputer());

async function thisComputer(): Promise<Surroundings> {
  const { FOYER_ADDRESS, FOYER_KEY } = env;
  return {
    installedFrom: await installedFrom(),
    environment: { FOYER_ADDRESS, FOYER_KEY },
    computerName: hostname().replace(/\.(local|lan|home)$/i, ""),
    fetch,
    print: (words) => process.stdout.write(`${words}\n`),
    note: (words) => process.stderr.write(`${words}\n`),
    kept: { read: readKept, write: writeKept, forget: () => rm(keptAt(), { force: true }) },
    readFile: (file) => (file === "-" ? buffer(process.stdin) : readFile(file)),
    asJpeg,
    saveNew,
    openInBrowser,
    wait: (seconds) => sleep(seconds * 1000),
    now: Date.now,
  };
}

async function installedFrom(): Promise<string | null> {
  const household = await readJson(new URL("household.json", import.meta.url));
  return typeof household?.address === "string" ? household.address : null;
}

function keptAt(): string {
  const base =
    platform === "win32"
      ? (env.APPDATA ?? path.join(homedir(), "AppData", "Roaming"))
      : env.XDG_CONFIG_HOME || path.join(homedir(), ".config");
  return path.join(base, "foyer", "connection.json");
}

async function readKept(): Promise<Kept | null> {
  const kept = await readJson(keptAt());
  const { address, key } = kept ?? {};
  return typeof address === "string" && typeof key === "string" ? { address, key } : null;
}

async function writeKept(kept: Kept): Promise<void> {
  const file = keptAt();
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await rm(file, { force: true });
  await writeFile(file, `${JSON.stringify(kept, null, 2)}\n`, { mode: 0o600 });
}

async function saveNew(file: string, bytes: Uint8Array): Promise<boolean> {
  try {
    await writeFile(file, bytes, { flag: "wx" });
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") return false;
    throw error;
  }
}

async function readJson(file: string | URL): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function openInBrowser(address: string): Promise<boolean> {
  const opener = browserOpener(address);
  if (!opener || env.SSH_CONNECTION) return false;
  const [program, ...given] = opener;
  return new Promise((resolve) => {
    const opening = spawn(program, given, { stdio: "ignore", detached: true });
    opening.once("error", () => resolve(false));
    opening.once("spawn", () => {
      opening.unref();
      resolve(true);
    });
  });
}

function browserOpener(address: string): [string, ...string[]] | null {
  if (platform === "darwin") return ["open", address];
  if (platform === "win32") return ["rundll32", "url.dll,FileProtocolHandler", address];
  return env.DISPLAY || env.WAYLAND_DISPLAY ? ["xdg-open", address] : null;
}

function goesThroughProxy(): boolean {
  return ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"].some((name) => env[name]);
}

function runAgainThroughProxy(): number {
  const again = spawnSync(process.execPath, process.argv.slice(1), {
    env: { ...env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" },
    stdio: "inherit",
  });
  return again.status ?? 1;
}
