import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followComingBack } from "../src/frame/coming-back";

let tab: EventTarget & { visibilityState: string };
let back: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  tab = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", tab);
  back = vi.fn<() => void>();
});
afterEach(() => vi.unstubAllGlobals());

function show(visibilityState: "visible" | "hidden") {
  tab.visibilityState = visibilityState;
  tab.dispatchEvent(new Event("visibilitychange"));
}

const focus = () => window.dispatchEvent(new Event("focus"));
const blur = () => window.dispatchEvent(new Event("blur"));

describe("followComingBack", () => {
  it("tells of someone who comes back from another tab, once", () => {
    followComingBack(back);
    blur();
    show("hidden");
    expect(back).not.toHaveBeenCalled();

    show("visible");
    focus();
    expect(back).toHaveBeenCalledOnce();
  });

  it("tells of someone who comes back once when the window hears of it before the tab", () => {
    followComingBack(back);
    show("hidden");
    focus();
    expect(back).not.toHaveBeenCalled();

    show("visible");
    expect(back).toHaveBeenCalledOnce();
  });

  it("tells of someone who comes back from an app beside Foyer, which stayed in sight", () => {
    followComingBack(back);
    blur();
    focus();
    expect(back).toHaveBeenCalledOnce();
  });

  it("tells each time someone comes back, but not while they stay", () => {
    followComingBack(back);
    focus();
    expect(back).not.toHaveBeenCalled();

    for (const _ of [1, 2]) {
      show("hidden");
      show("visible");
      focus();
    }
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("tells of the first time a tab opened out of sight is looked at", () => {
    tab.visibilityState = "hidden";
    followComingBack(back);
    show("visible");
    expect(back).toHaveBeenCalledOnce();
  });

  it("tells nothing once it's stopped", () => {
    const stop = followComingBack(back);
    stop();
    blur();
    show("hidden");
    show("visible");
    focus();
    expect(back).not.toHaveBeenCalled();
  });
});
