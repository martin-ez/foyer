import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sayOnceSettled } from "../../src/ipad/voice-over";
import { iPad } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

beforeEach(() => {
  vi.useFakeTimers();
  iPad.said = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("what VoiceOver says as words change", () => {
  it("is said once", () => {
    sayOnceSettled("2 of 5");
    vi.advanceTimersByTime(10_000);
    expect(iPad.said).toEqual(["2 of 5"]);
  });

  it("is only where words that change quickly stop", () => {
    let drop = () => {};
    for (const weeks of [2, 3, 4, 5]) {
      drop();
      drop = sayOnceSettled(`Every ${weeks} weeks`);
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(10_000);
    expect(iPad.said).toEqual(["Every 5 weeks"]);
  });
});
