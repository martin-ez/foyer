import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const client = path.join(import.meta.dirname, "..");
const day = 24 * 60 * 60 * 1000;
const settings = { APPLE_TEAM_ID: "ABCDE12345", EXPO_PUBLIC_BACKEND_URL: "https://foyer.example" };

/**
 * A home folder of its own, so the commands never reach the real launchd job or settings, with a
 * copy of the scripts in someone's checkout and, unless `scheduled` is false, in the job's.
 */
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
  const ipad = (where: string, args: string[], env: Record<string, string>) => {
    const run = spawnSync(process.execPath, [path.join(where, "scripts", "ipad.mjs"), ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", HOME: home, ...env },
    });
    return { exitCode: run.status, said: run.stdout + run.stderr };
  };
  return {
    installed(expiresIn: number) {
      mkdirSync(support, { recursive: true });
      const installed = {
        commit: "1234567890abcdef1234567890abcdef12345678",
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
      expect(said).toContain("Installed: 1234567,");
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
      for (const address of [{}, { EXPO_PUBLIC_BACKEND_URL: "http://localhost:8787" }]) {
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
  });
});
