import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { exitCodes } from "../scripts/ipad-plan.mjs";

const client = path.join(import.meta.dirname, "..");
const day = 24 * 60 * 60 * 1000;
const settings = { APPLE_TEAM_ID: "ABCDE12345", EXPO_PUBLIC_BACKEND_URL: "https://foyer.example" };

const commit = "1234567890abcdef1234567890abcdef12345678";
const main = "abcdef1234567890abcdef1234567890abcdef12";
const tools = ["curl", "git", "osascript", "plutil", "pnpm", "security", "xcodebuild", "xcrun"];

/** What the household's backend, the iPad and the Mac's tools say, and what became of them. */
type Mac = {
  household: "USUAL_APP_NEW" | "USUAL_APP_TODAYS" | null;
  main: string;
  head: string;
  broken: string[];
  isAway: boolean;
  onIPad: { opens: string; commit: string; backend: string } | null;
  notified: string[];
};

function sandbox({ scheduled = true } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "ipad-"));
  const support = path.join(home, "Library", "Application Support", "Foyer");
  const job = path.join(support, "checkout", "apps", "client");
  const mine = path.join(home, "foyer", "apps", "client");
  for (const copy of scheduled ? [job, mine] : [mine]) {
    mkdirSync(path.join(copy, "scripts"), { recursive: true });
    for (const file of ["scripts/ipad.mjs", "scripts/ipad-plan.mjs", "app.json"]) {
      cpSync(path.join(client, file), path.join(copy, file));
    }
  }
  const bin = path.join(home, "bin");
  const macFile = path.join(home, "mac.json");
  const mac: Mac = {
    household: "USUAL_APP_TODAYS",
    main,
    head: commit,
    broken: [],
    isAway: false,
    onIPad: null,
    notified: [],
  };
  mkdirSync(bin);
  writeFileSync(macFile, JSON.stringify(mac));
  for (const tool of tools) {
    const script = path.join(client, "test", "mac-tools.mjs");
    const run = `#!/bin/sh\nexec "${process.execPath}" "${script}" "${macFile}" ${tool} "$@"\n`;
    writeFileSync(path.join(bin, tool), run, { mode: 0o755 });
  }
  const readMac = (): Mac => JSON.parse(readFileSync(macFile, "utf8"));
  const ipad = (where: string, args: string[], env: Record<string, string>) => {
    const run = spawnSync(process.execPath, [path.join(where, "scripts", "ipad.mjs"), ...args], {
      encoding: "utf8",
      env: { NODE_ENV: "test", PATH: `${bin}:${process.env.PATH}`, HOME: home, ...env },
    });
    return { exitCode: run.status, said: run.stdout + run.stderr };
  };
  return {
    mac: readMac,
    set(changes: Partial<Mac>) {
      writeFileSync(macFile, JSON.stringify({ ...readMac(), ...changes }));
    },
    installed(expiresIn: number) {
      mkdirSync(support, { recursive: true });
      const installed = {
        commit,
        changed: false,
        installedAt: new Date(Date.now() - day).toISOString(),
        expires: new Date(Date.now() + expiresIn).toISOString(),
      };
      writeFileSync(path.join(support, "ipad.json"), JSON.stringify(installed));
    },
    withEnvLocal(file: string) {
      writeFileSync(path.join(mine, ".env.local"), file);
    },
    inJob: (args: string[], env: Record<string, string> = {}) => ipad(job, args, env),
    inMine: (args: string[], env: Record<string, string> = {}) => ipad(mine, args, env),
  };
}

describe("ipad", () => {
  it("lists its commands when given none it knows", () => {
    const { exitCode, said } = sandbox().inMine(["build"]);
    expect(exitCode).toBe(1);
    expect(said).toContain("install|refresh|schedule|unschedule|status");
  });

  describe("status", () => {
    it("says nothing is renewed or installed yet", () => {
      const { exitCode, said } = sandbox().inMine(["status"]);
      expect(exitCode).toBe(0);
      expect(said).toContain("Renewing: off");
      expect(said).toContain("Installed: nothing yet");
    });

    it("says which commit is installed and that it's signed", () => {
      const home = sandbox();
      home.installed(5 * day);
      const { said } = home.inMine(["status"]);
      expect(said).toContain("Installed: today's app at 1234567,");
      expect(said).toContain("Signed until");
      expect(said).not.toContain("no longer opens");
    });

    it("says when the signature has ended and the app no longer opens", () => {
      const home = sandbox();
      home.installed(-day);
      expect(home.inMine(["status"]).said).toContain("so the app no longer opens");
    });
  });

  describe("install", () => {
    it("asks for the team that signs the app", () => {
      const { exitCode, said } = sandbox().inMine(["install"]);
      expect(exitCode).toBe(1);
      expect(said).toContain("Set APPLE_TEAM_ID");
    });

    it("asks for the household's address, over HTTPS", () => {
      const home = sandbox();
      const addresses: Record<string, string>[] = [
        {},
        { EXPO_PUBLIC_BACKEND_URL: "http://localhost:8787" },
      ];
      for (const address of addresses) {
        const { exitCode, said } = home.inMine(["install"], {
          APPLE_TEAM_ID: "ABCDE12345",
          ...address,
        });
        expect(exitCode).toBe(1);
        expect(said).toContain("Set EXPO_PUBLIC_BACKEND_URL");
      }
    });

    it("reads its settings from the app's .env.local", () => {
      const home = sandbox();
      home.withEnvLocal("APPLE_TEAM_ID=ABCDE12345\n");
      expect(home.inMine(["install"]).said).toContain("Set EXPO_PUBLIC_BACKEND_URL");
    });

    it("installs the app the household uses, as the checkout has it", () => {
      const home = sandbox();
      home.set({ household: "USUAL_APP_NEW" });

      const { exitCode, said } = home.inMine(["install"], settings);

      expect(exitCode).toBe(0);
      expect(said).toContain("Installed the new app at 1234567 on Kitchen");
      const backend = settings.EXPO_PUBLIC_BACKEND_URL;
      expect(home.mac().onIPad).toEqual({ opens: "new", commit, backend });
      expect(home.inMine(["status"]).said).toContain("Installed: the new app at 1234567,");
    });

    it("installs the app it's asked for, whichever the household uses", () => {
      const home = sandbox();
      home.inMine(["install"], { ...settings, EXPO_PUBLIC_IPAD_APP: "new" });
      expect(home.mac().onIPad?.opens).toBe("new");

      home.set({ household: "USUAL_APP_NEW" });
      home.inMine(["install"], { ...settings, EXPO_PUBLIC_IPAD_APP: "" });
      expect(home.mac().onIPad?.opens).toBe("todays");
    });

    it("keeps to the app installed last when the backend doesn't say, or to today's", () => {
      const home = sandbox();
      home.set({ household: null });
      const { said } = home.inMine(["install"], settings);
      expect(said).toContain("didn't say which app it uses, so this keeps to today's app");
      expect(home.mac().onIPad?.opens).toBe("todays");

      home.set({ household: "USUAL_APP_NEW" });
      home.inMine(["install"], settings);
      home.set({ household: null });
      home.inMine(["install"], settings);
      expect(home.mac().onIPad?.opens).toBe("new");
    });
  });

  describe("refresh", () => {
    it("leaves the iPad alone while the signature has days to go", () => {
      const home = sandbox();
      home.installed(5 * day);
      const { exitCode, said } = home.inJob(["refresh"], settings);
      expect(exitCode).toBe(0);
      expect(said).toContain("Nothing to renew");
    });

    it("runs in the job's checkout when run from another", () => {
      const home = sandbox();
      home.installed(5 * day);
      const { exitCode, said } = home.inMine(["refresh"], settings);
      expect(exitCode).toBe(0);
      expect(said).toContain("Nothing to renew");
    });

    it("says to schedule the job first when there's none", () => {
      const { exitCode, said } = sandbox({ scheduled: false }).inMine(["refresh"], settings);
      expect(exitCode).toBe(1);
      expect(said).toContain("Nothing is scheduled");
    });

    it("installs main again once the signature is due", () => {
      const home = sandbox();
      home.installed(day);

      const { exitCode } = home.inJob(["refresh"], settings);

      expect(exitCode).toBe(0);
      expect(home.mac().onIPad).toMatchObject({ opens: "todays", commit: main });
    });

    it("installs the last commit that worked when main doesn't build", () => {
      const home = sandbox();
      home.installed(day);
      home.set({ broken: [main] });

      const { said } = home.inJob(["refresh"], settings);

      expect(said).toContain("Building main failed, so this installs the last build, 1234567.");
      expect(home.mac().onIPad).toMatchObject({ opens: "todays", commit });
    });
  });

  describe("refresh, once the household switches", () => {
    const later = "7654321fedcba7654321fedcba7654321fedcba7";

    function switched() {
      const home = sandbox();
      home.installed(5 * day);
      home.set({ household: "USUAL_APP_NEW" });
      return home;
    }

    it("installs the new app, though the signature isn't due", () => {
      const home = switched();

      const { said } = home.inJob(["refresh"], settings);

      expect(said).toContain("Installed the new app at abcdef1");
      expect(home.mac().onIPad).toMatchObject({ opens: "new", commit: main });
      expect(home.inJob(["refresh"], settings).said).toContain("Nothing to renew");
    });

    it("goes back to today's app as the iPad last had it, then follows main again", () => {
      const home = switched();
      home.inJob(["refresh"], settings);
      home.set({ household: "USUAL_APP_TODAYS", main: later });

      home.inJob(["refresh"], settings);
      expect(home.mac().onIPad).toMatchObject({ opens: "todays", commit });

      home.inJob(["refresh", "--now"], settings);
      expect(home.mac().onIPad).toMatchObject({ opens: "todays", commit: later });
    });

    it("leaves the iPad as it is while the backend doesn't answer", () => {
      const home = switched();
      home.set({ household: null });

      expect(home.inJob(["refresh"], settings).said).toContain("Nothing to renew");
      expect(home.mac().onIPad).toBeNull();
    });

    it("tells the owner when the new app can't be installed, but not when the iPad is away", () => {
      const home = switched();
      home.set({ isAway: true });
      expect(home.inJob(["refresh"], settings).exitCode).toBe(exitCodes.away);
      expect(home.mac().notified).toEqual([]);

      home.set({ isAway: false, broken: [main] });
      expect(home.inJob(["refresh"], settings).exitCode).toBe(exitCodes.build);
      const [notified] = home.mac().notified;
      expect(notified).toContain("still has today's app: installing the new app failed");
    });
  });
});
