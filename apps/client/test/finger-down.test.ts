import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { followDown } from "../src/frame/page-pointers";

let page: EventTarget;
const happens = (name: string) => page.dispatchEvent(new Event(name));

beforeEach(() => {
  page = new EventTarget();
  vi.stubGlobal("window", page);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("tells when a finger lands, and when it lifts or the browser takes it to scroll", () => {
  const told: boolean[] = [];
  followDown((isDown) => told.push(isDown));

  happens("pointerdown");
  happens("pointerup");
  expect(told).toEqual([true, false]);

  happens("pointerdown");
  happens("pointercancel");
  expect(told).toEqual([true, false, true, false]);
});

it("tells nothing once it's stopped", () => {
  const told: boolean[] = [];
  const stop = followDown((isDown) => told.push(isDown));
  happens("pointerdown");
  stop();
  happens("pointerup");
  expect(told).toEqual([true]);
});
