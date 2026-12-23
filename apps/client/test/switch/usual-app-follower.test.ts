import { beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/switch/kept-usual-app";
import { usualAppFollower } from "../../src/switch/usual-app-follower";

let usual: App | null;
let kept: App | null;
let changedOver: number;

function keepIt(app: App): boolean {
  kept = app;
  return true;
}

function followerOf(open: App | null, keep = keepIt) {
  return usualAppFollower({
    open,
    ask: async () => usual,
    keep,
    changeOver: () => {
      changedOver += 1;
    },
  });
}

beforeEach(() => {
  usual = null;
  kept = null;
  changedOver = 0;
});

describe("following which app opens at Foyer's usual address", () => {
  it.each<[App, App]>([
    ["todays", "new"],
    ["new", "todays"],
  ])("changes over from %s to %s, once, and keeps it for the next time", async (open, next) => {
    const look = followerOf(open);
    usual = next;

    await Promise.all([look(), look()]);

    expect(kept).toBe(next);
    expect(changedOver).toBe(1);
  });

  it("stays in the app that's open while it's still the one, and keeps it", async () => {
    usual = "todays";

    await followerOf("todays")();

    expect(kept).toBe("todays");
    expect(changedOver).toBe(0);
  });

  it("changes nothing while the backend can't say", async () => {
    await followerOf("new")();

    expect(kept).toBeNull();
    expect(changedOver).toBe(0);
  });

  it("never changes over from the new app at its own address, which still keeps the answer", async () => {
    usual = "todays";

    await followerOf(null)();

    expect(kept).toBe("todays");
    expect(changedOver).toBe(0);
  });

  it("stays when the browser can't keep the answer, which it would ask for again and again", async () => {
    usual = "new";

    await followerOf("todays", () => false)();

    expect(changedOver).toBe(0);
  });
});
