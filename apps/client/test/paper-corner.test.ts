import { describe, expect, it } from "vitest";
import {
  atRest,
  type CornerEvent,
  cornerAfter,
  cornerShows,
  PageTaps,
  type PaperCorner,
} from "../src/page/paper-corner-state";

const after = (...events: CornerEvent[]): PaperCorner => events.reduce(cornerAfter, atRest);

describe("a page's paper corner", () => {
  it("shows nothing at rest", () => {
    expect(cornerShows(atRest)).toBe(false);
    expect(atRest.open).toBe(false);
  });

  it("shows the button while a pointer is near the corner, and hides it once it's away", () => {
    const near = after({ type: "pointed", near: true, over: false });
    expect(cornerShows(near)).toBe(true);
    expect(near.open).toBe(false);
    expect(cornerShows(cornerAfter(near, { type: "pointed", near: false, over: false }))).toBe(
      false,
    );
  });

  it("slides the papers out once the pointer hovers the button, and keeps them out while it's near", () => {
    const open = after(
      { type: "pointed", near: true, over: false },
      { type: "pointed", near: true, over: true },
    );
    expect(open.open).toBe(true);
    const stays = cornerAfter(open, { type: "pointed", near: true, over: false });
    expect(stays.open).toBe(true);
    expect(cornerShows(stays)).toBe(true);
  });

  it("puts the papers away and hides everything once the pointer moves away", () => {
    const away = after(
      { type: "pointed", near: true, over: true },
      { type: "pointed", near: false, over: false },
    );
    expect(away.open).toBe(false);
    expect(cornerShows(away)).toBe(false);
  });

  it("puts the papers away when the page is tapped, leaving the button while the pointer is near", () => {
    const tapped = after(
      { type: "pointed", near: true, over: true },
      { type: "tapped", near: false },
    );
    expect(tapped.open).toBe(false);
    expect(cornerShows(tapped)).toBe(true);
  });

  it("shows the button for a while on a touch screen as the page opens, until that while is over", () => {
    const opened = after({ type: "opened" });
    expect(cornerShows(opened)).toBe(true);
    expect(cornerShows(cornerAfter(opened, { type: "timedOut" }))).toBe(false);
  });

  it("shows the button when a finger taps near the corner, and hides it when it taps elsewhere", () => {
    const near = after({ type: "tapped", near: true });
    expect(cornerShows(near)).toBe(true);
    expect(cornerShows(cornerAfter(near, { type: "tapped", near: false }))).toBe(false);
  });

  it("slides the papers out when the button is pressed, keeping them past the touch's while, until the page is tapped", () => {
    const pressed = after({ type: "opened" }, { type: "pressed" });
    expect(pressed.open).toBe(true);
    const later = cornerAfter(pressed, { type: "timedOut" });
    expect(later.open).toBe(true);
    expect(cornerShows(later)).toBe(true);
    const tapped = cornerAfter(later, { type: "tapped", near: true });
    expect(tapped.open).toBe(false);
    expect(cornerShows(tapped)).toBe(false);
  });

  it("puts the papers away once the keyboard's focus leaves the corner, unless the pointer is near", () => {
    const open = after({ type: "focused", focused: true }, { type: "pressed" });
    const left = cornerAfter(open, { type: "focused", focused: false });
    expect(left.open).toBe(false);
    expect(cornerShows(left)).toBe(false);
    const near = cornerAfter(open, { type: "pointed", near: true, over: false });
    expect(cornerAfter(near, { type: "focused", focused: false }).open).toBe(true);
  });

  it("keeps the papers out when a press that never had the keyboard's focus leaves them", () => {
    const pressed = after({ type: "pressed" }, { type: "focused", focused: false });
    expect(pressed.open).toBe(true);
  });

  it("shows the corner while something in it has the keyboard's focus, the papers too while away", () => {
    const focused = after({ type: "focused", focused: true });
    expect(cornerShows(focused)).toBe(true);
    const open = cornerAfter(focused, { type: "pressed" });
    expect(cornerAfter(open, { type: "pointed", near: false, over: false }).open).toBe(true);
    expect(cornerShows(cornerAfter(focused, { type: "focused", focused: false }))).toBe(false);
  });
});

describe("a page's taps", () => {
  it("tells whoever hears them where the page was tapped", () => {
    const taps = new PageTaps();
    const heard: { x: number; y: number }[] = [];
    taps.hear((at) => heard.push(at));
    taps.tapped({ x: 3, y: 4 });
    expect(heard).toEqual([{ x: 3, y: 4 }]);
  });

  it("tells only the latest to hear them, until it stops", () => {
    const taps = new PageTaps();
    const first: number[] = [];
    const latest: number[] = [];
    const stopFirst = taps.hear((at) => first.push(at.x));
    const stopLatest = taps.hear((at) => latest.push(at.x));
    stopFirst();
    taps.tapped({ x: 1, y: 0 });
    stopLatest();
    taps.tapped({ x: 2, y: 0 });
    expect(first).toEqual([]);
    expect(latest).toEqual([1]);
  });
});
