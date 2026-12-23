import { describe, expect, it, vi } from "vitest";
import {
  type KeyTimes,
  keyWords,
  ShortcutKey,
  type ShortcutKeyCalls,
} from "../../src/documents/settings/shortcut-key";

const noon = new Date(2026, 11, 23, 12).getTime();
const day = 24 * 60 * 60_000;

function keyWith(calls: Partial<ShortcutKeyCalls>) {
  const usual = { read: async () => null, make: async () => "a-new-key", remove: async () => {} };
  return new ShortcutKey({ ...usual, ...calls }, () => noon);
}

describe("a Shortcut's key", () => {
  it("is read, whether there is one or not", async () => {
    const none = keyWith({});
    expect(none.known.get()).toEqual({ is: "reading" });
    await none.read();
    expect(none.known.get()).toEqual({ is: "none" });

    const times: KeyTimes = { madeAt: noon - day, lastUsedAt: noon };
    const made = keyWith({ read: async () => times });
    await made.read();
    expect(made.known.get()).toEqual({ is: "made", ...times });
  });

  it("can be read again after that failed", async () => {
    const read = vi.fn(async (): Promise<KeyTimes | null> => null);
    read.mockRejectedValueOnce(new Error("Offline"));
    const key = keyWith({ read });

    await key.read();
    expect(key.known.get()).toEqual({ is: "unread" });

    await key.read();
    expect(key.known.get()).toEqual({ is: "none" });
  });

  it("shows a new key until someone is done with it, and then only when it was made", async () => {
    const key = keyWith({});
    await key.read();

    await key.make();
    expect(key.known.get()).toEqual({ is: "new", key: "a-new-key" });

    key.done();
    expect(key.known.get()).toEqual({ is: "made", madeAt: noon, lastUsedAt: null });
  });

  it("makes one key when asked twice at once, so the one shown is the one that works", async () => {
    const made: string[] = [];
    const make = async () => {
      made.push(`key ${made.length + 1}`);
      const answer = made.at(-1) ?? "";
      const firstIsSlower = made.length === 1 ? 10 : 0;
      await new Promise((resolve) => setTimeout(resolve, firstIsSlower));
      return answer;
    };
    const key = keyWith({ make });

    await Promise.all([key.make(), key.make()]);

    expect(key.known.get()).toEqual({ is: "new", key: made.at(-1) });
  });

  it("is gone once removed", async () => {
    const key = keyWith({ read: async () => ({ madeAt: noon, lastUsedAt: null }) });
    await key.read();

    await key.remove();

    expect(key.known.get()).toEqual({ is: "none" });
  });

  it("stays as it was when a change fails, and says so until the next try", async () => {
    const times: KeyTimes = { madeAt: noon, lastUsedAt: null };
    const fails = async () => {
      throw new Error("Offline");
    };
    const make = vi.fn(async () => "a-new-key").mockImplementationOnce(fails);
    const key = keyWith({ read: async () => times, make, remove: fails });
    await key.read();

    await key.remove();
    expect(key.known.get()).toEqual({ is: "made", ...times });
    expect(key.problem.get()).toBe("Removing the key didn’t work. Try again.");

    await key.make();
    expect(key.known.get()).toEqual({ is: "made", ...times });
    expect(key.problem.get()).toBe("Making a key didn’t work. Try again.");

    await key.make();
    expect(key.problem.get()).toBeNull();
  });
});

describe("the words for a key", () => {
  it("say when it was made and last used", () => {
    expect(keyWords({ madeAt: noon - 4 * day, lastUsedAt: noon }, "2026-12-23")).toBe(
      "Its key was made on Sat 19 Dec, and last used today.",
    );
    expect(keyWords({ madeAt: noon, lastUsedAt: null }, "2026-12-23")).toBe(
      "Its key was made today, and not used yet.",
    );
  });

  it("never put a use after today, when this device's clock is behind", () => {
    expect(keyWords({ madeAt: noon - 4 * day, lastUsedAt: noon + day }, "2026-12-23")).toBe(
      "Its key was made on Sat 19 Dec, and last used today.",
    );
  });
});
