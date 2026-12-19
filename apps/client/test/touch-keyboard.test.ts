import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => import("react-native-web"));
const { touchKeyboardOf } = await import("../src/shell/touch-keyboard");

describe("touchKeyboardOf", () => {
  it("takes a keyboard as tall as a touch keyboard for one", () => {
    expect(touchKeyboardOf(300)).toBe(300);
    expect(touchKeyboardOf(120)).toBe(120);
  });

  it("takes a hardware keyboard's bar of shortcuts, or no keyboard, for none", () => {
    expect(touchKeyboardOf(55)).toBe(0);
    expect(touchKeyboardOf(119)).toBe(0);
    expect(touchKeyboardOf(0)).toBe(0);
  });
});
