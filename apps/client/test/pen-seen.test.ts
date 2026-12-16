import { afterEach, describe, expect, it, vi } from "vitest";
import * as onTheIPad from "../src/ink/kept-pen";
import * as inTheBrowser from "../src/ink/kept-pen.web";
import { PenMemory, penRemembered, remembersPen } from "../src/ink/pen-seen";

const keychain = vi.hoisted(() => new Map<string, string>());

vi.mock("expo-secure-store", () => ({
  getItem: (key: string) => keychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    keychain.set(key, value);
  },
}));

afterEach(() => {
  keychain.clear();
  vi.unstubAllGlobals();
});

const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 16, 12);

function memory(keptAt: number | null, at: { now: number }) {
  const kept = { at: keptAt, writes: 0 };
  const pens = new PenMemory(
    {
      read: () => kept.at,
      keep: (touchedAt) => {
        kept.at = touchedAt;
        kept.writes++;
      },
    },
    () => at.now,
  );
  return { pens, kept };
}

describe("remembering a pen", () => {
  it("remembers a pen for 30 days after it last touched a page", () => {
    expect(remembersPen(null, now)).toBe(false);
    expect(remembersPen(now - day, now)).toBe(true);
    expect(remembersPen(now - penRemembered + 1, now)).toBe(true);
    expect(remembersPen(now - penRemembered, now)).toBe(false);
    expect(penRemembered).toBe(30 * day);
  });

  it("shows no pen until one touches a page, then tells those listening", () => {
    const { pens, kept } = memory(null, { now });
    const heard = vi.fn();
    pens.subscribe(heard);
    expect(pens.seen()).toBe(false);
    pens.touched();
    expect(pens.seen()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(kept.at).toBe(now);
    pens.touched();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("knows a pen it kept within 30 days as soon as it starts, and forgets one older", () => {
    expect(memory(now - 29 * day, { now }).pens.seen()).toBe(true);
    expect(memory(now - 31 * day, { now }).pens.seen()).toBe(false);
  });

  it("keeps a pen's touches at most once a day", () => {
    const at = { now };
    const { pens, kept } = memory(null, at);
    pens.touched();
    at.now += day / 2;
    pens.touched();
    expect(kept).toEqual({ at: now, writes: 1 });
    at.now = now + day;
    pens.touched();
    expect(kept).toEqual({ at: now + day, writes: 2 });
  });

  it("keeps a touch again once the clock has gone back a day", () => {
    const at = { now };
    const { pens, kept } = memory(now + 2 * day, at);
    pens.touched();
    expect(kept).toEqual({ at: now, writes: 1 });
  });
});

describe("where a device keeps its pen", () => {
  it("keeps when a pen last touched a page in the iPad's Keychain", async () => {
    expect(onTheIPad.readKeptPen()).toBeNull();
    await onTheIPad.keepPen(now);
    expect(onTheIPad.readKeptPen()).toBe(now);
    keychain.set("pen-touched", "not a time");
    expect(onTheIPad.readKeptPen()).toBeNull();
  });

  it("keeps when a pen last touched a page in the browser, or nothing when it can't", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
    });
    expect(inTheBrowser.readKeptPen()).toBeNull();
    await inTheBrowser.keepPen(now);
    expect(inTheBrowser.readKeptPen()).toBe(now);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("Storage is off.");
      },
      setItem: () => {
        throw new Error("Storage is off.");
      },
    });
    await inTheBrowser.keepPen(now);
    expect(inTheBrowser.readKeptPen()).toBeNull();
  });
});
