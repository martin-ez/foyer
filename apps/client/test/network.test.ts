import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { followNetwork } from "../src/frame/network";

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("tells of the browser going offline and coming back, until it's no longer followed", () => {
  const changed = vi.fn();
  const stop = followNetwork(changed);

  window.dispatchEvent(new Event("offline"));
  window.dispatchEvent(new Event("online"));
  stop();
  window.dispatchEvent(new Event("offline"));

  expect(changed.mock.calls).toEqual([[false], [true]]);
});
