import { newAppAddress } from "@foyer/shared/documents";
import { beforeEach, describe, expect, it, vi } from "vitest";

const iPadOS = vi.hoisted(() => ({ changed: (_: string) => {} }));

vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: (_: string, changed: (state: string) => void) => {
      iPadOS.changed = changed;
    },
  },
}));

const kept = new Map<string, string>();

vi.stubGlobal("localStorage", {
  getItem: (name: string) => kept.get(name) ?? null,
  setItem: (name: string, value: string) => kept.set(name, value),
});

async function openedApp() {
  vi.resetModules();
  const { thisBrowser } = await import("../../../src/documents/frame/this-browser");
  return thisBrowser;
}

beforeEach(() => kept.clear());

describe("the way someone took through the iPad's app", () => {
  it("starts at the new app's own address", async () => {
    const browser = await openedApp();
    expect(browser.pathname()).toBe(newAppAddress);
    expect(browser.at()).toBeNull();
  });

  it("goes back and forth, and says so", async () => {
    const browser = await openedApp();
    const popped = vi.fn();
    browser.whenPopped(popped);
    browser.replace(0, "/new");
    browser.push(1, "/new/garden");
    browser.push(2, "/new/garden/seeds");

    browser.go(-2);
    await vi.waitFor(() => expect(popped).toHaveBeenCalledOnce());
    expect([browser.at(), browser.pathname()]).toEqual([0, "/new"]);

    browser.go(1);
    await vi.waitFor(() => expect(popped).toHaveBeenCalledTimes(2));
    expect([browser.at(), browser.pathname()]).toEqual([1, "/new/garden"]);
  });

  it("forgets what was ahead once someone goes elsewhere", async () => {
    const browser = await openedApp();
    const popped = vi.fn();
    browser.whenPopped(popped);
    browser.replace(0, "/new");
    browser.push(1, "/new/garden");
    browser.go(-1);
    await vi.waitFor(() => expect(popped).toHaveBeenCalledOnce());
    browser.push(1, "/new/home");

    browser.go(1);
    await vi.waitFor(() => expect(popped).toHaveBeenCalledTimes(2));
    expect(browser.pathname()).toBe("/new/home");
  });

  it("says when someone leaves the app and comes back", async () => {
    const browser = await openedApp();
    const [left, back] = [vi.fn(), vi.fn()];
    browser.whenSeen({ left, back });

    iPadOS.changed("inactive");
    expect(left).not.toHaveBeenCalled();
    iPadOS.changed("background");
    expect(left).toHaveBeenCalledOnce();
    iPadOS.changed("active");
    expect(back).toHaveBeenCalledOnce();
  });

  it("is kept until the app opens again, but for the pages that were open", async () => {
    const before = await openedApp();
    before.lastPlace.write({ id: "garden", at: 5 } as never);
    before.entries.write([]);

    const after = await openedApp();
    expect(after.lastPlace.read()).toEqual({ id: "garden", at: 5 });
    expect(after.entries.read()).toBeNull();
  });
});
