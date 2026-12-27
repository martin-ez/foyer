import { beforeEach, describe, expect, it, vi } from "vitest";

const iPadOS = vi.hoisted(() => ({ says: (_: { isConnected?: boolean }) => {} }));

vi.mock("expo-network", () => ({
  addNetworkStateListener: (says: typeof iPadOS.says) => {
    iPadOS.says = says;
  },
}));

const wifi = () => iPadOS.says({ isConnected: true });
const airplaneMode = () => iPadOS.says({ isConnected: false });

async function openedApp() {
  vi.resetModules();
  return await import("../../src/frame/network");
}

beforeEach(() => {
  iPadOS.says = () => {};
});

describe("the iPad's network", () => {
  it("is told of once as it goes and once as it's back", async () => {
    const { followNetwork } = await openedApp();
    const changed = vi.fn();
    followNetwork(changed);

    wifi();
    expect(changed).not.toHaveBeenCalled();
    airplaneMode();
    airplaneMode();
    expect(changed.mock.calls).toEqual([[false]]);
    wifi();
    wifi();
    expect(changed.mock.calls).toEqual([[false], [true]]);
  });

  it("is told of when the app opens without one", async () => {
    const { followNetwork } = await openedApp();
    const changed = vi.fn();
    followNetwork(changed);

    airplaneMode();

    expect(changed.mock.calls).toEqual([[false]]);
  });

  it("counts as there while the iPad doesn't say", async () => {
    const { followNetwork, isOnNetwork } = await openedApp();
    const changed = vi.fn();
    followNetwork(changed);

    iPadOS.says({});

    expect(isOnNetwork()).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it("says whether there's one now", async () => {
    const { isOnNetwork } = await openedApp();

    expect(isOnNetwork()).toBe(true);
    airplaneMode();
    expect(isOnNetwork()).toBe(false);
    wifi();
    expect(isOnNetwork()).toBe(true);
  });

  it("is told of to everyone who follows it, until they stop", async () => {
    const { followNetwork } = await openedApp();
    const [stays, leaves] = [vi.fn(), vi.fn()];
    followNetwork(stays);
    const stop = followNetwork(leaves);

    airplaneMode();
    stop();
    wifi();

    expect(stays.mock.calls).toEqual([[false], [true]]);
    expect(leaves.mock.calls).toEqual([[false]]);
  });
});
