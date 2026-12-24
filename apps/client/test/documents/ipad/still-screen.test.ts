import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepStill } from "../../../src/documents/design/still-screen";
import { asElement, iPad, PretendView } from "./pretend-ipad";

vi.mock("expo", async () => (await import("./pretend-ipad")).expo);
vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("the iPad's screen shows nothing new until the timers set after it was held have run", () => {
  keepStill(asElement(new PretendView()));
  let wasHeld = false;
  setTimeout(() => {
    wasHeld = iPad.holdsScreen;
  });

  vi.runAllTimers();

  expect(wasHeld).toBe(true);
  expect(iPad.holdsScreen).toBe(false);
});
