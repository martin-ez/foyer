import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { create } from "@bufbuild/protobuf";
import { MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SqlFile } from "../../../src/documents/sync/sqlite-storage";
import { sqliteFile } from "./sqlite-file";

const ipad = vi.hoisted(() => ({
  keychain: new Map<string, string>(),
  localStorages: new Map<string, Map<string, string>>(),
  file: (_: string): SqlFile => {
    throw new Error("No folder yet.");
  },
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => ipad.keychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => ipad.keychain.set(key, value),
  deleteItemAsync: async (key: string) => ipad.keychain.delete(key),
}));

vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: (name: string) => ipad.file(name).open(),
  deleteDatabaseAsync: (name: string) => ipad.file(name).remove(),
}));

vi.mock("expo-sqlite/kv-store", () => ({
  SQLiteStorage: class {
    readonly #kept: Map<string, string>;
    constructor(name: string) {
      this.#kept = ipad.localStorages.get(name) ?? new Map();
      ipad.localStorages.set(name, this.#kept);
    }
    getLengthSync = () => this.#kept.size;
    getKeyByIndexSync = (index: number) => [...this.#kept.keys()][index] ?? null;
    getItemSync = (key: string) => this.#kept.get(key) ?? null;
    setItemSync = (key: string, value: string) => void this.#kept.set(key, value);
    removeItemSync = (key: string) => this.#kept.delete(key);
    clearSync = () => this.#kept.clear();
  },
}));

vi.mock("expo/fetch", () => ({ fetch: globalThis.fetch }));

const alex = create(MemberSchema, { id: "alex", name: "Alex" });
const ticked = { changeId: "tick milk", order: 1, change: new Uint8Array([1]) };
let folder = "";

async function openApp({ trial }: { trial: boolean }) {
  vi.resetModules();
  vi.stubEnv("EXPO_PUBLIC_IPAD_TRIAL", trial ? "1" : "");
  const { provideLocalStorage } = await import("../../../src/documents/ipad/local-storage");
  provideLocalStorage();
  const tokens = await import("../../../src/session/session-token");
  const { keptSignIn, forgetSignIn } = await import("../../../src/documents/kept-sign-in");
  const { deviceStorage } = await import("../../../src/documents/sync/on-device");
  return {
    async use(token: string) {
      await tokens.keepSessionToken(token);
      await tokens.keepSignedInMember(alex);
      await keptSignIn.signedIn(alex);
      const storage = deviceStorage(alex.id);
      storage.startCopy(token);
      storage.keepChanges([ticked]);
      await storage.close();
    },
    async signOut() {
      await forgetSignIn();
      await tokens.forgetSessionToken();
    },
    async finds() {
      const storage = deviceStorage(alex.id);
      const { copy, changes } = await storage.load();
      await storage.close();
      return {
        token: await tokens.readSessionToken(),
        todaysMember: (await tokens.readSignedInMember())?.name,
        member: (await keptSignIn.member())?.name,
        copy: copy?.generation,
        unsent: changes.map(({ changeId }) => changeId),
      };
    },
  };
}

const nothing = {
  token: null,
  todaysMember: undefined,
  member: undefined,
  copy: undefined,
  unsent: [],
};
const everythingOf = (token: string) => ({
  token,
  todaysMember: "Alex",
  member: "Alex",
  copy: token,
  unsent: ["tick milk"],
});

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "foyer-"));
  const files = new Map<string, SqlFile>();
  ipad.file = (name) => {
    const file = files.get(name) ?? sqliteFile(path.join(folder, name));
    files.set(name, file);
    return file;
  };
  ipad.keychain.clear();
  ipad.localStorages.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(folder, { recursive: true });
});

describe("a trial of the new app on the iPad", () => {
  it("leaves nothing that an app calling the household finds", async () => {
    await (await openApp({ trial: true })).use("trial");

    expect(await (await openApp({ trial: false })).finds()).toEqual(nothing);
  });

  it("finds nothing of the household's, and leaves it as it was", async () => {
    await (await openApp({ trial: false })).use("household");

    const trial = await openApp({ trial: true });
    expect(await trial.finds()).toEqual(nothing);
    await trial.use("trial");

    expect(await (await openApp({ trial: false })).finds()).toEqual(everythingOf("household"));
  });

  it("goes on where it was the next time it opens", async () => {
    await (await openApp({ trial: true })).use("trial");

    expect(await (await openApp({ trial: true })).finds()).toEqual(everythingOf("trial"));
  });

  it("deletes only its own copy when someone signs out of it", async () => {
    await (await openApp({ trial: false })).use("household");
    const trial = await openApp({ trial: true });
    await trial.use("trial");

    await trial.signOut();

    expect(await trial.finds()).toEqual(nothing);
    expect(await (await openApp({ trial: false })).finds()).toEqual(everythingOf("household"));
  });
});

describe("the iPad's localStorage", () => {
  it("keeps, lists and forgets things as a browser's does", async () => {
    await openApp({ trial: false });
    localStorage.setItem("look", "dark");
    localStorage.setItem("place", "garden");

    expect([localStorage.length, localStorage.key(1)]).toEqual([2, "place"]);
    expect(localStorage.getItem("look")).toBe("dark");

    localStorage.removeItem("look");
    expect(localStorage.getItem("look")).toBeNull();

    localStorage.clear();
    expect(localStorage.length).toBe(0);
  });
});
