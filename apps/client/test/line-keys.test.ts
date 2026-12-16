import { describe, expect, it } from "vitest";
import { lineKeyOf } from "../src/text/line-keys";

describe("lineKeyOf", () => {
  it("reads the keys that act on lines", () => {
    expect(lineKeyOf({ key: "Enter" })).toBe("return");
    expect(lineKeyOf({ key: "Enter", shiftKey: true })).toBe("return");
    expect(lineKeyOf({ key: "Tab" })).toBe("stepIn");
    expect(lineKeyOf({ key: "Tab", shiftKey: true })).toBe("stepOut");
    expect(lineKeyOf({ key: "Backspace" })).toBe("backspace");
    expect(lineKeyOf({ key: "ArrowUp", altKey: true })).toBe("moveUp");
    expect(lineKeyOf({ key: "ArrowDown", altKey: true })).toBe("moveDown");
    expect(lineKeyOf({ key: "ArrowUp", shiftKey: true })).toBe("pickUp");
    expect(lineKeyOf({ key: "ArrowDown", shiftKey: true })).toBe("pickDown");
    expect(lineKeyOf({ key: "ArrowUp" })).toBe("up");
    expect(lineKeyOf({ key: "ArrowDown" })).toBe("down");
    expect(lineKeyOf({ key: "b", metaKey: true })).toBe("bold");
    expect(lineKeyOf({ key: "i", metaKey: true })).toBe("italic");
    expect(lineKeyOf({ key: "d", metaKey: true })).toBe("tick");
    expect(lineKeyOf({ key: "Enter", metaKey: true })).toBe("open");
    expect(lineKeyOf({ key: "z", metaKey: true })).toBe("undo");
    expect(lineKeyOf({ key: "Escape" })).toBe("escape");
  });

  it("takes Control for ⌘ away from a Mac, and a capital with Caps Lock on", () => {
    expect(lineKeyOf({ key: "b", ctrlKey: true })).toBe("bold");
    expect(lineKeyOf({ key: "Z", metaKey: true })).toBe("undo");
  });

  it("leaves other keys to type or move the caret as usual", () => {
    expect(lineKeyOf({ key: "a" })).toBeNull();
    expect(lineKeyOf({ key: "b" })).toBeNull();
    expect(lineKeyOf({ key: "ArrowUp", metaKey: true })).toBeNull();
    expect(lineKeyOf({ key: "Backspace", altKey: true })).toBeNull();
    expect(lineKeyOf({ key: "z", metaKey: true, shiftKey: true })).toBeNull();
    expect(lineKeyOf({ key: "Tab", metaKey: true })).toBeNull();
    expect(lineKeyOf({ key: "c", metaKey: true })).toBeNull();
  });
});
