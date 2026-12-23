import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { App } from "../../src/switch/kept-usual-app";
import { whichApp } from "../../src/switch/which-app";

const space = "019a8f4e-5c00-7000-8000-0000000000a2";
const item = "019a8f4e-5c00-7000-8000-0000000000b1";

function at(address: string, kept: App | null, ask: () => Promise<App | null> = async () => null) {
  return whichApp(new URL(address, "https://foyer.example"), { kept, ask });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the app that opens at Foyer's usual address", () => {
  it.each<App>(["todays", "new"])(
    "is the one the browser kept, without asking: %s",
    async (kept) => {
      const ask = vi.fn();

      expect(await at("/calendar", kept, ask)).toEqual({
        app: kept,
        address: "/calendar",
        isUsual: true,
      });
      expect(ask).not.toHaveBeenCalled();
    },
  );

  it("is the one the backend answers in a browser that kept none", async () => {
    expect((await at("/", null, async () => "new")).app).toBe("new");
    expect((await at("/", null, async () => "todays")).app).toBe("todays");
  });

  it("is today's when the backend can't say, or takes too long", async () => {
    expect((await at("/", null)).app).toBe("todays");

    const waiting = at("/", null, () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(2000);

    expect((await waiting).app).toBe("todays");
  });
});

describe("an address of the other app", () => {
  it.each([
    [`/spaces/${space}`, `/${space}`],
    [`/spaces/${space}?open=${space}&open=${item}`, `/${item}`],
    [`/inbox?open=${item}`, `/${item}`],
    ["/budget", "/budget"],
    ["/?error=not-allowed", "/?error=not-allowed"],
  ])("opens the same page in the new app: %s", async (address, opens) => {
    expect((await at(address, "new")).address).toBe(opens);
  });

  it.each(["/today", "/settings", `/${item}`])(
    "opens the start of today's app: %s",
    async (address) => {
      expect((await at(address, "todays")).address).toBe("/");
    },
  );

  it("is left alone when it's one of today's app's", async () => {
    const address = `/spaces/${space}?open=${item}`;

    expect((await at(address, "todays")).address).toBe(address);
  });
});

describe("the new app's own address", () => {
  it("opens the new app beside today's before the switch", async () => {
    const opening = { app: "new", address: "/new/today", isUsual: false };

    expect(await at("/new/today", "todays")).toEqual(opening);
    expect(await at("/new/today", null)).toEqual(opening);
  });

  it("leads to the usual one once the household has switched", async () => {
    expect(await at(`/new/${item}`, "new")).toEqual({
      app: "new",
      address: `/${item}`,
      isUsual: true,
    });
    expect((await at("/new", "new")).address).toBe("/");
  });
});
