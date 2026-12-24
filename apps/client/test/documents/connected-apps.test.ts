import { describe, expect, it, vi } from "vitest";
import {
  appWords,
  type ConnectedApp,
  ConnectedApps,
  type ConnectedAppsCalls,
  isWorking,
  keyNameProblem,
  rowWords,
} from "../../src/documents/settings/connected-apps";
import { NewKey } from "../../src/documents/settings/new-key";

const now = new Date(2026, 11, 22, 12).getTime();
const day = 24 * 60 * 60_000;

function app(id: string, changed: Partial<ConnectedApp> = {}): ConnectedApp {
  const never = { lastUsedAt: null, removedAt: null, goneAt: null };
  return { id, name: `App ${id}`, connectedAt: now - 20 * day, ...never, ...changed };
}

/** Apps in a household of their own, which removes and restores them as the backend does. */
function appsIn(household: ConnectedApp[], calls: Partial<ConnectedAppsCalls> = {}) {
  const change = (id: string, changed: Partial<ConnectedApp>) => {
    const found = household.find((each) => each.id === id);
    if (found) Object.assign(found, changed);
  };
  const usual: ConnectedAppsCalls = {
    list: async () =>
      [...household]
        .sort((a, b) => Number(isWorking(b)) - Number(isWorking(a)))
        .map((each) => ({ ...each })),
    make: async (name) => {
      const made = app("new", { name, connectedAt: now });
      household.unshift(made);
      return { key: "foyer_new", app: made };
    },
    remove: async (id) => change(id, { removedAt: now, goneAt: now + 30 * day }),
    restore: async (id) => change(id, { removedAt: null, goneAt: null }),
  };
  return new ConnectedApps({ ...usual, ...calls }, () => now);
}

const listed = ({ known }: ConnectedApps) => known.get().apps?.map(({ id }) => id);

describe("the connected apps", () => {
  it("are read, and stay as they were when that fails", async () => {
    const list = vi.fn(async () => [app("one")]);
    list.mockRejectedValueOnce(new Error("Offline"));
    const apps = appsIn([], { list });
    expect(apps.known.get()).toEqual({ apps: null, failed: false });

    await apps.read();
    expect(apps.known.get()).toEqual({ apps: null, failed: true });
    await apps.read();
    expect(apps.known.get()).toEqual({ apps: [app("one")], failed: false });
    list.mockRejectedValueOnce(new Error("Offline"));
    await apps.read();
    expect(apps.known.get()).toEqual({ apps: [app("one")], failed: true });
  });

  it("have one removed at once, under those that still work, and back with Undo", async () => {
    const apps = appsIn([app("one"), app("two")]);
    await apps.read();

    const removing = apps.remove("one");
    expect(listed(apps)).toEqual(["two", "one"]);
    expect(apps.known.get().apps?.[1]).toMatchObject({ id: "one", removedAt: now });
    expect(await removing).toBe(true);
    expect(apps.known.get().apps?.[1]).toMatchObject({ goneAt: now + 30 * day });

    expect(await apps.restore("one")).toBe(true);
    expect(apps.known.get().apps?.every(isWorking)).toBe(true);
    expect(listed(apps)).toEqual(["one", "two"]);
  });

  it("show one as it was when removing it, or bringing it back, didn't work", async () => {
    const fails = async () => {
      throw new Error("Offline");
    };
    const removed = app("two", { removedAt: now - day, goneAt: now + 29 * day });
    const apps = appsIn([app("one"), removed], { remove: fails, restore: fails });
    await apps.read();
    const before = apps.known.get();

    expect(await apps.remove("one")).toBe(false);
    expect(apps.known.get()).toEqual(before);
    expect(await apps.restore("two")).toBe(false);
    expect(apps.known.get()).toEqual(before);
  });

  it("aren't undone by an answer from before a change", async () => {
    let answer = (_: ConnectedApp[]) => {};
    const list = vi.fn(async () => [app("one", { removedAt: now })]);
    list.mockResolvedValueOnce([app("one")]);
    const apps = appsIn([], { list });
    await apps.read();
    list.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const reading = apps.read();
    await apps.remove("one");
    answer([app("one")]);
    await reading;
    expect(apps.known.get().apps?.some(isWorking)).toBe(false);
  });

  it("have a new one first once its key is made", async () => {
    const apps = appsIn([app("one")]);
    await apps.read();
    expect(await apps.make("Weekly planner", "Europe/Madrid")).toBe("foyer_new");
    expect(listed(apps)).toEqual(["new", "one"]);
  });

  it("are forgotten once someone signs out, with whatever was still being read", async () => {
    const apps = appsIn([app("one")]);
    await apps.read();
    const reading = apps.read();
    apps.signedOut();
    await reading;
    expect(apps.known.get()).toEqual({ apps: null, failed: false });
  });
});

describe("what's said of a connected app", () => {
  const used = app("one", { lastUsedAt: now - 5 * 60_000 });
  const removed = app("one", { removedAt: now, goneAt: now + 30 * day });

  it("is when it was last used, on its row", () => {
    expect(rowWords(used, now)).toBe("Used 5 minutes ago");
    expect(rowWords(app("one"), now)).toBe("Not used yet");
  });

  it("is also when it was connected, on its page", () => {
    expect(appWords(used, now)).toBe("Connected on 2 December. Last used 5 minutes ago.");
    expect(appWords(app("one"), now)).toBe("Connected on 2 December. Not used yet.");
  });

  it("is until when it stays once it's removed", () => {
    expect(rowWords(removed, now)).toBe("Removed. It stays here until 21 January");
    expect(appWords(removed, now)).toBe(
      "Connected on 2 December. Removed just now. It stays in the list until 21 January.",
    );
  });

  it("is only that it's removed while the household hasn't said until when it stays", () => {
    const justNow = { ...removed, goneAt: null };
    expect(rowWords(justNow, now)).toBe("Removed");
    expect(appWords(justNow, now)).toBe("Connected on 2 December. Removed just now.");
  });
});

describe("a new key", () => {
  it("is made for an agent with a name, and known with it", async () => {
    const make = vi.fn(async () => "foyer_new");
    const key = new NewKey(make);
    await key.make("  Weekly planner ");
    expect(make).toHaveBeenCalledWith("Weekly planner");
    expect(key.at.get()).toEqual({ is: "made", name: "Weekly planner", key: "foyer_new" });
  });

  it.each(["", "  ", "x".repeat(61), "Sam\nlaptop"])("isn't made for the name %j", async (name) => {
    const make = vi.fn(async () => "foyer_new");
    const key = new NewKey(make);
    await key.make(name);
    expect(make).not.toHaveBeenCalled();
    expect(key.at.get()).toEqual({ is: "naming", problem: keyNameProblem(name) });
    expect(keyNameProblem(name)).not.toBeNull();
  });

  it("can be tried again when making it didn't work", async () => {
    const make = vi.fn(async () => "foyer_new");
    make.mockRejectedValueOnce(new Error("Offline"));
    const key = new NewKey(make);
    await key.make("Weekly planner");
    expect(key.at.get()).toEqual({ is: "naming", problem: expect.stringContaining("Try again") });
    await key.make("Weekly planner");
    expect(key.at.get()).toMatchObject({ is: "made" });
  });

  it("is made once, however many times someone presses", async () => {
    const make = vi.fn(async () => "foyer_new");
    const key = new NewKey(make);
    await Promise.all([key.make("Weekly planner"), key.make("Weekly planner")]);
    expect(make).toHaveBeenCalledOnce();
  });
});
