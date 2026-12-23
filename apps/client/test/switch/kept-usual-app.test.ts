import { afterEach, describe, expect, it, vi } from "vitest";
import { keptUsualApp } from "../../src/switch/kept-usual-app";
import { PretendTab } from "./pretend-tab";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the app a browser remembers", () => {
  it("is none until it's told, then the last one it was told", () => {
    new PretendTab();
    expect(keptUsualApp.read()).toBeNull();

    expect(keptUsualApp.write("new")).toBe(true);
    expect(keptUsualApp.read()).toBe("new");

    keptUsualApp.write("todays");
    expect(keptUsualApp.read()).toBe("todays");
  });

  it("is none in a browser that keeps nothing, which says so", () => {
    new PretendTab({ keepsNothing: true });

    expect(keptUsualApp.write("new")).toBe(false);
    expect(keptUsualApp.read()).toBeNull();
  });
});
