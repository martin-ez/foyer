// `pnpm --filter @foyer/client ipad <command>` installs the iPad app on the household's iPad from
// this Mac, signed by a free Apple account, whose signature lasts 7 days, and keeps renewing it
// over Wi-Fi.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildSettings,
  callsItsBackend,
  checkEvery,
  exitCodes,
  isDue,
  jobPath,
  launchAgent,
  pickIPad,
  previewFor,
  renewBefore,
  shouldWarn,
  signingAdvice,
  signingProblem,
} from "./ipad-plan.mjs";

const client = path.resolve(import.meta.dirname, "..");
const root = path.resolve(client, "..", "..");
const home = os.homedir();
const support = path.join(home, "Library", "Application Support", "Foyer");
const jobCheckout = path.join(support, "checkout");
const installedFile = path.join(support, "ipad.json");
const lockFolder = path.join(support, "ipad.lock");
const logs = path.join(home, "Library", "Logs", "Foyer");
const jobLog = path.join(logs, "ipad.log");
const buildLog = path.join(logs, "ipad-build.log");
const label = "io.github.martin-ez.foyer.ipad";
const launchAgentFile = path.join(home, "Library", "LaunchAgents", `${label}.plist`);
const profileFolders = [
  path.join(home, "Library", "MobileDevice", "Provisioning Profiles"),
  path.join(home, "Library", "Developer", "Xcode", "UserData", "Provisioning Profiles"),
];
const appConfig = JSON.parse(fs.readFileSync(path.join(client, "app.json"), "utf8")).expo;
const hours = checkEvery / 3600;
const days = renewBefore / (24 * 3600 * 1000);
const seeDocs = "docs/installing.md explains how.";

class Failure extends Error {
  /** @param {string} message @param {number} [exitCode] */
  constructor(message, exitCode = exitCodes.failed) {
    super(message);
    this.exitCode = exitCode;
  }
}

/** @type {Record<string, (options: string[]) => void>} */
const commands = { install, refresh, schedule, unschedule, status, trial, today };
const [name = "", ...options] = process.argv.slice(2);
const command = commands[name];
if (!command) {
  console.error(`Usage: pnpm --filter @foyer/client ipad ${Object.keys(commands).join("|")}`);
  console.error(`docs/installing.md explains each.`);
  process.exit(1);
}
try {
  command(options);
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  say(error.message);
  process.exit(error.exitCode);
}

/**
 * Builds this checkout's release build, signs it afresh and installs it on the iPad: today's app,
 * or, with `--trial <address>`, as `trial` runs it, the new one, calling the preview there.
 * @param {string[]} options
 */
function install(options) {
  const config = readConfig();
  const preview = options[0] === "--trial" ? pickPreview(config, options[1]) : undefined;
  const settings = buildSettings(config.backend, preview);
  const ipad = findIPad(config.ipad);
  rotateBuildLog();
  const commit = run("git", ["rev-parse", "HEAD"]).trim();
  const changed = run("git", ["status", "--porcelain"]).trim() !== "";
  step("Generating the contracts", "pnpm", ["--filter", "@foyer/shared", "generate"]);
  step(
    "Generating the iPad app's project",
    "pnpm",
    ["exec", "expo", "prebuild", "--platform", "ios", "--clean"],
    { cwd: client, env: { ...settings, CI: "1", EXPO_NO_GIT_STATUS: "1", EXPO_NO_TELEMETRY: "1" } },
  );
  const app = buildWithNewSignature(config, ipad, settings);
  if (
    !callsItsBackend(fs.readFileSync(path.join(app.path, "main.jsbundle")), config.backend, preview)
  ) {
    throw new Failure(
      `The app that was built doesn't call ${preview ?? config.backend} alone, so it wasn't installed.`,
    );
  }
  step(`Installing it on ${ipad.name}`, "xcrun", [
    ...["devicectl", "device", "install", "app", "--device", ipad.id, app.path],
    ...["--timeout", "600"],
  ]);
  const installed = {
    commit,
    changed,
    installedAt: new Date().toISOString(),
    expires: app.expires,
    ...(preview ? { trial: preview } : {}),
  };
  fs.mkdirSync(support, { recursive: true });
  fs.writeFileSync(installedFile, `${JSON.stringify(installed, null, 2)}\n`);
  say(`Installed ${describe(installed)} on ${ipad.name}, signed until ${when(app.expires)}.`);
}

/**
 * Installs the new app over today's, from this checkout's commit, calling the preview at `named` or
 * the one beside the household's address. The scheduled job then renews that same commit.
 * @param {string[]} options
 */
function trial([named]) {
  const config = readConfig();
  const preview = pickPreview(config, named);
  if (run("git", ["status", "--porcelain"]).trim() !== "") {
    throw new Failure("Commit your changes first: the job renews the trial from its commit.");
  }
  inJobCheckout(config, () => {
    run("git", ["fetch", "--quiet", root, "HEAD"], jobCheckout);
    installCommit(config, run("git", ["rev-parse", "HEAD"]).trim(), preview);
  });
  say("The job renews the trial until `pnpm --filter @foyer/client ipad today` puts today's back.");
}

/** Ends the trial: installs the latest `main`'s app of today again, which the job goes on renewing. */
function today() {
  const config = readConfig();
  inJobCheckout(config, () => installMain(config, readInstalled()));
}

/**
 * What the scheduled job runs: when the signature is due for renewal, or with `--now`, installs
 * the latest `main` again, or the last build that worked when `main` doesn't build. During a trial,
 * it installs the trial's commit again instead.
 * @param {string[]} options
 */
function refresh(options) {
  if (!sameFolder(root, jobCheckout)) {
    refreshInJobCheckout(options);
    return;
  }
  const installed = readInstalled();
  if (!options.includes("--now") && !isDue(installed, Date.now())) {
    say(`Nothing to renew: the iPad app is signed until ${when(installed?.expires)}.`);
    return;
  }
  const unlock = lock();
  try {
    renew(installed);
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    if (shouldWarn(installed, Date.now(), error.exitCode === exitCodes.signing)) {
      const ends = installed ? `stops opening ${when(installed.expires)}` : "isn't installed";
      notify(`The iPad app ${ends}: renewing it failed. ${error.message.split("\n")[0]}`);
    }
    throw error;
  } finally {
    unlock();
  }
}

/** @param {ReturnType<typeof readInstalled>} installed */
function renew(installed) {
  const config = readConfig();
  findIPad(config.ipad);
  rotateBuildLog();
  if (installed?.trial) installCommit(config, installed.commit, installed.trial);
  else installMain(config, installed);
}

/**
 * @param {Config} config
 * @param {ReturnType<typeof readInstalled>} installed
 */
function installMain(config, installed) {
  say("Fetching main…");
  run("git", ["fetch", "--quiet", "origin", "main"], jobCheckout);
  const main = run("git", ["rev-parse", "FETCH_HEAD"], jobCheckout).trim();
  try {
    installCommit(config, main);
  } catch (error) {
    const lastCommitted = installed?.changed ? undefined : installed?.commit;
    if (!(error instanceof Failure) || error.exitCode !== exitCodes.build) throw error;
    if (!lastCommitted || lastCommitted === main) throw error;
    say(
      `main doesn't build, so this installs the last build that did, ${lastCommitted.slice(0, 7)}.`,
    );
    installCommit(config, lastCommitted);
  }
}

/**
 * Installs a commit from the job's checkout, with that commit's own version of this script.
 * @param {Config} config
 * @param {string} commit
 * @param {string} [preview]
 */
function installCommit(config, commit, preview) {
  run("git", ["checkout", "--quiet", "--force", "--detach", commit], jobCheckout);
  step(
    `Installing the dependencies of ${commit.slice(0, 7)}`,
    "pnpm",
    ["install", "--frozen-lockfile"],
    { cwd: jobCheckout },
  );
  const args = preview ? ["install", "--trial", preview] : ["install"];
  const exitCode = runScriptOf(jobCheckout, args, { ...process.env, ...configEnv(config) });
  if (exitCode !== 0) throw new Failure(`Installing ${commit.slice(0, 7)} failed.`, exitCode);
}

/**
 * Does `work` in the job's checkout once the iPad is there, while the job itself stays out of it.
 * @param {Config} config
 * @param {() => void} work
 */
function inJobCheckout(config, work) {
  needJobCheckout();
  const unlock = lock();
  try {
    findIPad(config.ipad);
    rotateBuildLog();
    work();
  } finally {
    unlock();
  }
}

function needJobCheckout() {
  if (fs.existsSync(jobCheckout)) return;
  throw new Failure("Nothing is scheduled: run `pnpm --filter @foyer/client ipad schedule`.");
}

/**
 * @param {Config} config
 * @param {string | undefined} named
 */
function pickPreview(config, named) {
  const picked = previewFor(config.backend, named);
  if ("problem" in picked) throw new Failure(`${picked.problem} ${seeDocs}`);
  return picked.preview;
}

/** @param {string[]} options */
function refreshInJobCheckout(options) {
  needJobCheckout();
  const config = readConfig();
  const env = { ...process.env, ...configEnv(config) };
  process.exitCode = runScriptOf(jobCheckout, ["refresh", ...options], env);
}

/**
 * @param {string} checkout
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 */
function runScriptOf(checkout, args, env = process.env) {
  const script = path.join(checkout, "apps", "client", "scripts", "ipad.mjs");
  const run = spawnSync(process.execPath, [script, ...args], {
    cwd: checkout,
    stdio: "inherit",
    env,
  });
  return run.status ?? exitCodes.failed;
}

/** Sets up the launchd job that renews the iPad app, then renews it at once if it's due. */
function schedule() {
  const config = readConfig();
  if (!fs.existsSync(jobCheckout)) {
    say(`Cloning Foyer into ${jobCheckout}, for the job to build from…`);
    fs.mkdirSync(support, { recursive: true });
    run("git", ["clone", "--quiet", "--branch", "main", httpsRemote(), jobCheckout]);
    rotateBuildLog();
    step("Installing its dependencies", "pnpm", ["install", "--frozen-lockfile"], {
      cwd: jobCheckout,
    });
  }
  const pnpm = findOnPath("pnpm");
  const job = launchAgent({
    label,
    command: [
      ...["/usr/bin/caffeinate", "-i", pnpm, "--dir", jobCheckout],
      ...["--filter", "@foyer/client", "ipad", "refresh"],
    ],
    env: { PATH: jobPath(process.env.PATH ?? ""), ...configEnv(config) },
    log: jobLog,
  });
  fs.mkdirSync(path.dirname(launchAgentFile), { recursive: true });
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(launchAgentFile, job);
  spawnSync("launchctl", ["bootout", `${userDomain()}/${label}`], { stdio: "ignore" });
  run("launchctl", ["bootstrap", userDomain(), launchAgentFile]);
  say(
    `Scheduled: every ${hours} hours, this Mac renews the iPad app once less than ${days} days ` +
      `of its signature are left, and says what it did in ${jobLog}.`,
  );
  refreshInJobCheckout([]);
}

/** Removes the launchd job. The app keeps opening until its signature ends. */
function unschedule() {
  spawnSync("launchctl", ["bootout", `${userDomain()}/${label}`], { stdio: "ignore" });
  fs.rmSync(launchAgentFile, { force: true });
  const installed = readInstalled();
  const until = installed ? `, until ${when(installed.expires)}` : "";
  say(`Stopped renewing the iPad app. It keeps opening as long as it's signed${until}.`);
  if (fs.existsSync(jobCheckout)) say(`Delete ${jobCheckout} to free the space it builds in.`);
}

/** Says whether the job is on, what's installed and until when it's signed. */
function status() {
  const scheduled =
    fs.existsSync(launchAgentFile) &&
    spawnSync("launchctl", ["print", `${userDomain()}/${label}`], { stdio: "ignore" }).status === 0;
  say(
    scheduled
      ? `Renewing: on, checked every ${hours} hours, once less than ${days} days are left.`
      : "Renewing: off. `pnpm --filter @foyer/client ipad schedule` turns it on.",
  );
  const installed = readInstalled();
  if (installed) {
    const expires = Date.parse(installed.expires);
    say(`Installed: ${describe(installed)}, on ${when(installed.installedAt)}.`);
    if (installed.trial) say(`Trial: it's the new app, calling ${installed.trial}.`);
    say(
      expires < Date.now()
        ? `Signed until: ${when(installed.expires)}, so the app no longer opens.`
        : `Signed until: ${when(installed.expires)}. Renewed from ${when(expires - renewBefore)}.`,
    );
  } else {
    say("Installed: nothing yet, by these commands.");
  }
  say(`What the job did: ${jobLog}. The last build's output: ${buildLog}.`);
}

/** @typedef {{ team: string, backend: string, ipad: string | undefined }} Config */

/** @returns {Config} */
function readConfig() {
  const local = path.join(client, ".env.local");
  if (fs.existsSync(local)) process.loadEnvFile(local);
  const team = process.env.APPLE_TEAM_ID;
  const backend = process.env.EXPO_PUBLIC_BACKEND_URL;
  if (!team || !/^[A-Z0-9]{10}$/.test(team)) {
    throw new Failure(`Set APPLE_TEAM_ID to the id of the team that signs the app. ${seeDocs}`);
  }
  if (!backend?.startsWith("https://")) {
    throw new Failure(`Set EXPO_PUBLIC_BACKEND_URL to the household's address. ${seeDocs}`);
  }
  return { team, backend, ipad: process.env.IPAD || undefined };
}

/** @param {Config} config @returns {Record<string, string>} */
function configEnv(config) {
  return {
    APPLE_TEAM_ID: config.team,
    EXPO_PUBLIC_BACKEND_URL: config.backend,
    ...(config.ipad ? { IPAD: config.ipad } : {}),
  };
}

/** @param {string | undefined} wanted */
function findIPad(wanted) {
  const list = path.join(os.tmpdir(), `foyer-devices-${process.pid}.json`);
  run("xcrun", ["devicectl", "list", "devices", "--quiet", "--json-output", list]);
  const devices = JSON.parse(fs.readFileSync(list, "utf8")).result.devices;
  fs.rmSync(list, { force: true });
  const picked = pickIPad(devices, wanted);
  if ("problem" in picked) throw new Failure(`${picked.problem} ${seeDocs}`);
  if (!picked.ipad.reachable) {
    throw new Failure(
      `${picked.ipad.name} isn't reachable: it needs to be awake, and on this Mac's Wi-Fi or plugged in.`,
      exitCodes.away,
    );
  }
  return picked.ipad;
}

/**
 * @param {Config} config
 * @param {import("./ipad-plan.mjs").IPad} ipad
 * @param {ReturnType<typeof buildSettings>} settings
 */
function buildWithNewSignature(config, ipad, settings) {
  const checkout = createHash("sha256").update(root).digest("hex").slice(0, 12);
  const derivedData = path.join(support, "builds", checkout);
  const app = path.join(
    derivedData,
    "Build",
    "Products",
    "Release-iphoneos",
    `${appConfig.name}.app`,
  );
  const appId = `${config.team}.${appConfig.ios.bundleIdentifier}`;
  const forRegisteredIPads = "generic/platform=iOS";
  const registeringThisIPad = `id=${ipad.udid}`;
  for (const destination of [forRegisteredIPads, registeringThisIPad]) {
    const aside = moveCachedProfilesAside(appId);
    try {
      xcodebuild(config, derivedData, destination, settings);
    } catch (error) {
      aside.restore();
      const unsigned = error instanceof Failure && error.exitCode === exitCodes.signing;
      if (!unsigned || destination === registeringThisIPad) throw error;
      say(`Xcode couldn't sign it for the team's devices, so this registers ${ipad.name}.`);
      continue;
    }
    aside.discard();
    const profile = readProfile(path.join(app, "embedded.mobileprovision"));
    if (profile?.devices.includes(ipad.udid)) return { path: app, expires: profile.expires };
    say(`The new signature doesn't cover ${ipad.name}, so this registers it with the team.`);
  }
  throw new Failure(`Xcode's signature doesn't cover ${ipad.name}. Plug it in and try again.`);
}

/**
 * @param {Config} config
 * @param {string} derivedData
 * @param {string} destination
 * @param {ReturnType<typeof buildSettings>} settings
 */
function xcodebuild(config, derivedData, destination, settings) {
  const scheme = appConfig.name;
  const start = fs.existsSync(buildLog) ? fs.statSync(buildLog).size : 0;
  try {
    step(
      "Building and signing the app",
      "xcodebuild",
      [
        ...["-workspace", `${scheme}.xcworkspace`, "-scheme", scheme, "-configuration", "Release"],
        ...["-destination", destination, "-derivedDataPath", derivedData],
        ...["-allowProvisioningUpdates", "-allowProvisioningDeviceRegistration"],
        ...[`DEVELOPMENT_TEAM=${config.team}`, "build"],
      ],
      { cwd: path.join(client, "ios"), env: settings },
    );
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    const problem = signingProblem(fs.readFileSync(buildLog, "utf8").slice(start));
    if (problem) {
      const advice = signingAdvice(problem);
      throw new Failure(`Xcode couldn't sign the app: ${problem}\n${advice}`, exitCodes.signing);
    }
    throw new Failure(error.message, exitCodes.build);
  }
}

/** @param {string} appId */
function moveCachedProfilesAside(appId) {
  fs.mkdirSync(support, { recursive: true });
  const aside = fs.mkdtempSync(path.join(support, "profiles-"));
  /** @type {{ from: string, to: string }[]} */
  const moved = [];
  for (const folder of profileFolders) {
    if (!fs.existsSync(folder)) continue;
    for (const file of fs.readdirSync(folder)) {
      if (!file.endsWith(".mobileprovision")) continue;
      const from = path.join(folder, file);
      if (readProfile(from)?.appId !== appId) continue;
      const to = path.join(aside, `${moved.length}-${file}`);
      fs.renameSync(from, to);
      moved.push({ from, to });
    }
  }
  return {
    restore() {
      for (const { from, to } of moved) fs.renameSync(to, from);
      fs.rmSync(aside, { recursive: true, force: true });
    },
    discard() {
      fs.rmSync(aside, { recursive: true, force: true });
    },
  };
}

/** @param {string} file */
function readProfile(file) {
  const plist = path.join(os.tmpdir(), `foyer-profile-${process.pid}.plist`);
  try {
    run("security", ["cms", "-D", "-i", file, "-o", plist]);
    const read = (/** @type {string} */ key, /** @type {string} */ format) =>
      spawnSync("plutil", ["-extract", key, format, "-o", "-", plist], { encoding: "utf8" });
    const devices = read("ProvisionedDevices", "json");
    return {
      appId: read("Entitlements.application-identifier", "raw").stdout.trim(),
      expires: read("ExpirationDate", "raw").stdout.trim(),
      /** @type {string[]} */
      devices: devices.status === 0 ? JSON.parse(devices.stdout) : [],
    };
  } catch {
    return undefined;
  } finally {
    fs.rmSync(plist, { force: true });
  }
}

function lock() {
  fs.mkdirSync(support, { recursive: true });
  const owner = path.join(lockFolder, "pid");
  try {
    fs.mkdirSync(lockFolder);
  } catch {
    const pid = Number(fs.existsSync(owner) ? fs.readFileSync(owner, "utf8") : 0);
    if (pid && isRunning(pid)) throw new Failure("The iPad app is already being renewed.");
    fs.rmSync(lockFolder, { recursive: true, force: true });
    fs.mkdirSync(lockFolder);
  }
  fs.writeFileSync(owner, String(process.pid));
  return () => fs.rmSync(lockFolder, { recursive: true, force: true });
}

/** @param {number} pid */
function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** @returns {{ commit: string, changed: boolean, installedAt: string, expires: string, trial?: string } | undefined} */
function readInstalled() {
  try {
    return JSON.parse(fs.readFileSync(installedFile, "utf8"));
  } catch {
    return undefined;
  }
}

/** @param {{ commit: string, changed: boolean }} installed */
function describe(installed) {
  return `${installed.commit.slice(0, 7)}${installed.changed ? " with uncommitted changes" : ""}`;
}

function run(/** @type {string} */ command, /** @type {string[]} */ args, cwd = root) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Failure(
      `${command} ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`,
    );
  }
  return result.stdout;
}

/**
 * @param {string} title
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, env?: Record<string, string> }} [options]
 */
function step(title, command, args, options = {}) {
  say(`${title}…`);
  const log = fs.openSync(buildLog, "a");
  fs.writeSync(log, `\n$ ${[command, ...args].join(" ")}\n`);
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    env: { ...process.env, ...options.env },
    stdio: ["ignore", log, log],
  });
  fs.closeSync(log);
  if (result.status !== 0) {
    const said = lastOf(buildLog, 64 * 1024)
      .trimEnd()
      .split("\n")
      .slice(-15)
      .join("\n");
    throw new Failure(`${title} failed. The end of ${buildLog}:\n${said}`);
  }
}

function rotateBuildLog() {
  fs.mkdirSync(logs, { recursive: true });
  if (fs.existsSync(buildLog) && fs.statSync(buildLog).size > 20 * 1024 * 1024) {
    fs.renameSync(buildLog, buildLog.replace(/\.log$/, ".old.log"));
  }
}

/** @param {string} file @param {number} bytes */
function lastOf(file, bytes) {
  const size = fs.statSync(file).size;
  const handle = fs.openSync(file, "r");
  const buffer = Buffer.alloc(Math.min(size, bytes));
  fs.readSync(handle, buffer, 0, buffer.length, size - buffer.length);
  fs.closeSync(handle);
  return buffer.toString("utf8");
}

function say(/** @type {string} */ message) {
  console.log(process.stdout.isTTY ? message : `${new Date().toISOString()} ${message}`);
}

/** @param {string} message */
function notify(message) {
  spawnSync("osascript", [
    ...["-e", "on run argv", "-e", 'display notification (item 1 of argv) with title "Foyer"'],
    ...["-e", "end run", message],
  ]);
}

/** @param {string | number | undefined} time */
function when(time) {
  if (time === undefined) return "an unknown time";
  return new Date(time).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
  });
}

function httpsRemote() {
  const remote = run("git", ["remote", "get-url", "origin"]).trim();
  const ssh = /^git@github\.com:(.+)$/.exec(remote);
  return ssh ? `https://github.com/${ssh[1]}` : remote;
}

/** @param {string} program */
function findOnPath(program) {
  for (const folder of jobPath(process.env.PATH ?? "").split(":")) {
    const file = path.join(folder, program);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {}
  }
  throw new Failure(`${program} isn't on the PATH.`);
}

/** @param {string} one @param {string} other */
function sameFolder(one, other) {
  try {
    return fs.realpathSync(one) === fs.realpathSync(other);
  } catch {
    return false;
  }
}

function userDomain() {
  return `gui/${process.getuid?.() ?? 0}`;
}
