import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const client = path.join(import.meta.dirname, "..");
const household = "https://foyer.home.workers.dev";
const preview = "https://preview-foyer.home.workers.dev";
const day = 24 * 60 * 60 * 1000;

const standIns = {
  curl: `echo '{"usualApp":"USUAL_APP_TODAYS"}'`,
  pnpm: "exit 0",
  security: 'cp "$4" "$6"',
  plutil: `case "$2" in
    ProvisionedDevices) echo '["kitchen-udid"]' ;;
    ExpirationDate) echo 2099-01-01T00:00:00Z ;;
    *) echo ABCDE12345.io.github.martin-ez.foyer ;;
  esac`,
  xcodebuild: `if grep -q "doesn't build" ../../../changed; then exit 1; fi
  while [ "$1" != "-derivedDataPath" ]; do shift; done
  app="$2/Build/Products/Release-iphoneos/Foyer.app"
  calls="$EXPO_PUBLIC_BACKEND_URL"
  if [ -f "$HOME/stale-address" ]; then calls="$(cat "$HOME/stale-address")"; fi
  mkdir -p "$app"
  echo profile > "$app/embedded.mobileprovision"
  echo "$EXPO_PUBLIC_IPAD_APP|$EXPO_PUBLIC_IPAD_TRIAL|$calls" > "$app/main.jsbundle"`,
  xcrun: `if [ "$2" = list ]; then cp "$HOME/devices.json" "$6"
  else cp "$7/main.jsbundle" "$HOME/on-the-ipad"; fi`,
};

const today = `||${household}`;
const trial = `new|1|${preview}`;

let home = "";
let mine = "";
let job = "";
let installedFile = "";

function git(cwd: string, ...args: string[]) {
  const identity = ["-c", "user.name=Alex", "-c", "user.email=alex@example.com"];
  const run = spawnSync("git", [...identity, ...args], { cwd, encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout.trim();
}

function commit(checkout: string, says: string) {
  writeFileSync(path.join(checkout, "changed"), says);
  git(checkout, "add", ".");
  git(checkout, "commit", "--quiet", "--no-gpg-sign", "-m", says);
  return git(checkout, "rev-parse", "HEAD");
}

function ipad(args: string[], { from = mine } = {}) {
  const script = path.join(from, "apps", "client", "scripts", "ipad.mjs");
  const run = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      HOME: home,
      PATH: `${path.join(home, "bin")}:${process.env.PATH}`,
      APPLE_TEAM_ID: "ABCDE12345",
      EXPO_PUBLIC_BACKEND_URL: household,
    },
  });
  return { exitCode: run.status, said: run.stdout + run.stderr };
}

const onTheIPad = () => {
  const file = path.join(home, "on-the-ipad");
  return existsSync(file) ? readFileSync(file, "utf8").trim() : "nothing";
};

const installed = () => JSON.parse(readFileSync(installedFile, "utf8"));

function pairIPad(tunnelState: string) {
  const kitchen = {
    identifier: "kitchen",
    deviceProperties: { name: "Kitchen" },
    hardwareProperties: { udid: "kitchen-udid", reality: "physical", deviceType: "iPad" },
    connectionProperties: { tunnelState },
  };
  const listed = JSON.stringify({ result: { devices: [kitchen] } });
  writeFileSync(path.join(home, "devices.json"), listed);
}

function endSignatureIn(time: number) {
  const expires = new Date(Date.now() + time).toISOString();
  writeFileSync(installedFile, JSON.stringify({ ...installed(), expires }));
}

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "ipad-trial-"));
  const main = path.join(home, "main");
  const support = path.join(home, "Library", "Application Support", "Foyer");
  mine = path.join(home, "mine");
  job = path.join(support, "checkout");
  installedFile = path.join(support, "ipad.json");

  pairIPad("connected");
  mkdirSync(path.join(home, "bin"));
  for (const [name, does] of Object.entries(standIns)) {
    writeFileSync(path.join(home, "bin", name), `#!/bin/sh\n${does}\n`);
    chmodSync(path.join(home, "bin", name), 0o755);
  }
  mkdirSync(path.join(main, "apps", "client", "scripts"), { recursive: true });
  mkdirSync(path.join(main, "apps", "client", "ios"));
  writeFileSync(path.join(main, "apps", "client", "ios", "project"), "");
  for (const file of ["scripts/ipad.mjs", "scripts/ipad-plan.mjs", "app.json"]) {
    cpSync(path.join(client, file), path.join(main, "apps", "client", file));
  }
  git(home, "init", "--quiet", "--initial-branch", "main", main);
  commit(main, "today's app");
  git(home, "clone", "--quiet", main, mine);
  git(home, "clone", "--quiet", main, job);
}, 30_000);

afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("a trial on the iPad", { timeout: 60_000 }, () => {
  it("installs the new app, calling the preview, from the checkout's commit", () => {
    const tried = commit(mine, "the new app");

    const { exitCode, said } = ipad(["trial"]);

    expect(said).toContain("The job renews the trial");
    expect(exitCode).toBe(0);
    expect(onTheIPad()).toBe(trial);
    expect(installed()).toMatchObject({ commit: tried, changed: false, trial: preview });
    const { said: status } = ipad(["status"]);
    expect(status).toContain("Installed: the new app at");
    expect(status).toContain(`Trial: it calls ${preview}.`);
  });

  it("calls the preview it's given", () => {
    expect(ipad(["trial", "https://trial.example"]).exitCode).toBe(0);
    expect(onTheIPad()).toBe("new|1|https://trial.example");
  });

  it("is renewed by the job from its own commit, whatever main is by then", () => {
    const tried = commit(mine, "the new app");
    ipad(["trial"]);
    commit(path.join(home, "main"), "a later main");
    endSignatureIn(2 * day);
    rmSync(path.join(home, "on-the-ipad"));

    expect(ipad(["refresh"], { from: job }).exitCode).toBe(0);

    expect(onTheIPad()).toBe(trial);
    expect(installed()).toMatchObject({ commit: tried, trial: preview });
  });

  it("goes on while its signature isn't due, though the household uses today's app", () => {
    ipad(["trial"]);

    expect(ipad(["refresh"], { from: job }).said).toContain("Nothing to renew");
    expect(onTheIPad()).toBe(trial);
  });

  it("ends with the latest main's app of today, which the job renews again", () => {
    commit(mine, "the new app");
    ipad(["trial"]);
    const latest = commit(path.join(home, "main"), "a later main");

    expect(ipad(["today"]).exitCode).toBe(0);

    expect(onTheIPad()).toBe(today);
    expect(installed()).toMatchObject({ commit: latest });
    expect(installed()).not.toHaveProperty("trial");
    expect(ipad(["status"]).said).not.toContain("Trial:");

    const later = commit(path.join(home, "main"), "an even later main");
    endSignatureIn(2 * day);
    expect(ipad(["refresh"], { from: job }).exitCode).toBe(0);
    expect(onTheIPad()).toBe(today);
    expect(installed()).toMatchObject({ commit: later });
  });

  it("ends with its own commit's app of today when main doesn't build", () => {
    const tried = commit(mine, "the new app");
    ipad(["trial"]);
    commit(path.join(home, "main"), "a main that doesn't build");

    const { exitCode, said } = ipad(["today"]);

    expect(said).toContain("main doesn't build");
    expect(exitCode).toBe(0);
    expect(onTheIPad()).toBe(today);
    expect(installed()).toMatchObject({ commit: tried });
    expect(installed()).not.toHaveProperty("trial");
  });

  it("goes on when the iPad is away as today's app is put back", () => {
    ipad(["trial"]);
    pairIPad("unavailable");

    const { exitCode, said } = ipad(["today"]);

    expect(exitCode).toBe(3);
    expect(said).toContain("isn't reachable");
    expect(installed()).toHaveProperty("trial", preview);
  });

  it("refuses the household's own address", () => {
    const { exitCode, said } = ipad(["trial", household]);

    expect(exitCode).toBe(1);
    expect(said).toContain("the household's own address");
    expect(onTheIPad()).toBe("nothing");
  });

  it("never installs a build that calls the household", () => {
    writeFileSync(path.join(home, "stale-address"), household);

    const { exitCode, said } = ipad(["trial"]);

    expect(exitCode).toBe(1);
    expect(said).toContain("so it wasn't installed");
    expect(onTheIPad()).toBe("nothing");
    expect(existsSync(installedFile)).toBe(false);
  });

  it("asks to commit changes first, since the job renews a commit", () => {
    writeFileSync(path.join(mine, "changed"), "not committed");

    const { exitCode, said } = ipad(["trial"]);

    expect(exitCode).toBe(1);
    expect(said).toContain("Commit your changes first");
    expect(onTheIPad()).toBe("nothing");
  });

  it.each(["trial", "today"])("needs the job to be scheduled for %s", (command) => {
    rmSync(job, { recursive: true });

    const { exitCode, said } = ipad([command]);

    expect(exitCode).toBe(1);
    expect(said).toContain("Nothing is scheduled");
  });
});
