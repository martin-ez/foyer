import { describe, expect, it } from "vitest";
import { Grip } from "../../src/documents/calendar/grip";

describe("a press on a page whose things can be held", () => {
  it("says whether it only ended what someone was doing", () => {
    const window = new EventTarget();
    const grip = new Grip();
    let isTyping = true;
    grip.guard(window as HTMLElement, () => isTyping);

    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new Event("click"));
    expect(grip.onlyStopped).toBe(true);

    isTyping = false;
    window.dispatchEvent(new Event("pointerdown"));
    expect(grip.onlyStopped).toBe(false);
  });
});
