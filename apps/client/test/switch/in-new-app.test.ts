import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../../src/documents/household/household";
import { PretendTab } from "./pretend-tab";

vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("expo-secure-store", () => ({ getItemAsync: async () => null }));

let tab: PretendTab;
let follow: (where: { isUsual: boolean }) => void;
let connection: Awaited<ReturnType<typeof openHousehold>>;

const goingBackTakes = 2000;
const settled = () => vi.advanceTimersByTimeAsync(goingBackTakes);

/** Opens a household in the new app, with this many changes still to send. */
async function openHousehold(count: number) {
  const { running } = await import("../../src/documents/household/running");
  const { Store } = await import("../../src/documents/frame/store");
  const online = new Store(true);
  const waiting = new Store({ count, since: null });
  running.set({ memberId: "me", connection: { online, waiting } } as unknown as Household);
  return { online, waiting };
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  tab = new PretendTab();
  tab.household = "new";
  follow = (await import("../../src/switch/in-new-app")).followInNewApp;
  connection = await openHousehold(0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the new app, open while the household goes back", () => {
  it("stays while the household uses it", async () => {
    follow({ isUsual: true });
    await settled();

    expect(tab.left).toEqual([]);
  });

  it.each([
    ["it comes back into sight", () => tab.comeBack()],
    ["its connection goes", () => connection.online.set(false)],
  ])("opens today's app when it asks as %s", async (_, happens) => {
    follow({ isUsual: true });
    await settled();
    tab.household = "todays";

    happens();
    await settled();

    expect(tab.left).toEqual(["/"]);
  });

  it("sends what was written first", async () => {
    connection = await openHousehold(2);
    tab.household = "todays";
    follow({ isUsual: true });
    await settled();
    expect(tab.left).toEqual([]);

    connection.waiting.set({ count: 0, since: null });

    expect(tab.left).toEqual(["/"]);
  });

  it("doesn't wait forever for what can't be sent", async () => {
    await openHousehold(2);
    tab.household = "todays";

    follow({ isUsual: true });
    await vi.advanceTimersByTimeAsync(15_000);

    expect(tab.left).toEqual(["/"]);
  });

  it("stays open at an address of its own, whichever app the household uses", async () => {
    tab.household = "todays";

    follow({ isUsual: false });
    await settled();

    expect(tab.left).toEqual([]);
  });
});
