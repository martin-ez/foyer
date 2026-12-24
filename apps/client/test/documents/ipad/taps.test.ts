import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fingerDown,
  fingerUp,
  followTapsElsewhere,
  keepsTyping,
} from "../../../src/documents/ipad/taps";

const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } }) as never;

const tapped = vi.fn();
let stop = () => {};

beforeEach(() => {
  tapped.mockClear();
  stop = followTapsElsewhere(tapped);
});
afterEach(() => stop());

describe("a tap on the iPad while someone types", () => {
  it("is noticed anywhere that doesn't keep them typing", () => {
    fingerDown(at(100, 100));
    fingerUp(at(103, 98));

    expect(tapped).toHaveBeenCalledOnce();
  });

  it("isn't noticed on what keeps them typing, but the next one elsewhere is", () => {
    fingerDown(at(100, 100));
    keepsTyping.onTouchStart?.(at(100, 100));
    fingerUp(at(100, 100));
    expect(tapped).not.toHaveBeenCalled();

    fingerDown(at(300, 100));
    fingerUp(at(300, 100));
    expect(tapped).toHaveBeenCalledOnce();
  });

  it("isn't one when the finger moved, as to scroll", () => {
    fingerDown(at(100, 100));
    fingerUp(at(100, 160));

    expect(tapped).not.toHaveBeenCalled();
  });

  it("isn't noticed any longer once following them stopped", () => {
    stop();
    fingerDown(at(100, 100));
    fingerUp(at(100, 100));

    expect(tapped).not.toHaveBeenCalled();
  });
});
