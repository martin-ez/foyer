import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PretendTab } from "./pretend-tab";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("expo-secure-store", () => ({ getItemAsync: async () => null }));

let tab: PretendTab;
let follow: () => void;
let foundFrozen: () => void;
let holdReload: () => () => void;

const settled = () => vi.advanceTimersByTimeAsync(100);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  tab = new PretendTab();
  follow = (await import("../../src/switch/in-todays-app")).followInTodaysApp;
  foundFrozen = (await import("../../src/shell/frozen")).foundFrozen;
  holdReload = (await import("../../src/shell/reload-holds")).holdReload;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("today's app, open while the household switches", () => {
  it("stays while the household uses it, or can't be asked", async () => {
    follow();
    await settled();
    tab.household = null;
    tab.comeBack();
    await settled();

    expect(tab.left).toEqual([]);
  });

  it("opens the new app at the same address when the household has switched already", async () => {
    tab.household = "new";

    follow();
    await settled();

    expect(tab.left).toEqual(["reloaded"]);
  });

  it.each([
    ["it's told that the household takes no changes", () => foundFrozen()],
    ["it comes back into sight", () => tab.comeBack()],
  ])("asks again when %s", async (_, happens) => {
    follow();
    await settled();
    tab.household = "new";

    happens();
    await settled();

    expect(tab.left).toEqual(["reloaded"]);
  });

  it("waits while something open would lose what's in it", async () => {
    const letGo = holdReload();
    tab.household = "new";
    follow();
    await settled();
    expect(tab.left).toEqual([]);

    letGo();
    await settled();

    expect(tab.left).toEqual(["reloaded"]);
  });

  it("waits while someone is typing", async () => {
    tab.startTyping();
    tab.household = "new";
    follow();
    await settled();
    expect(tab.left).toEqual([]);

    tab.stopTyping();
    await settled();

    expect(tab.left).toEqual(["reloaded"]);
  });
});
