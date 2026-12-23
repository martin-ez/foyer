import { describe, expect, it } from "vitest";
import {
  isFromCorner,
  nameInReactNative,
  placeOf,
  unsetInReactNative,
  valueInReactNative,
} from "../../../src/documents/ipad/written-styles";

describe("the styles that move views on the iPad", () => {
  it("have React Native's names", () => {
    expect(nameInReactNative("padding-right")).toBe("paddingRight");
    expect(nameInReactNative("zIndex")).toBe("zIndex");
  });

  it("have numbers for lengths and leave the rest", () => {
    expect(valueInReactNative("top", "-12.5px")).toBe(-12.5);
    expect(valueInReactNative("opacity", "0.4")).toBe(0.4);
    expect(valueInReactNative("width", "50%")).toBe("50%");
    expect(valueInReactNative("display", "none")).toBe("none");
  });

  it("have a transform in its parts", () => {
    expect(valueInReactNative("transform", "translate(4px, -2px) scale(0.5, 1)")).toEqual([
      { translateX: 4 },
      { translateY: -2 },
      { rotate: "0deg" },
      { scaleX: 0.5 },
      { scaleY: 1 },
    ]);
    expect(valueInReactNative("transform", "translateY(12px)")).toContainEqual({ translateY: 12 });
  });

  it("are unset as React Native takes it", () => {
    expect(unsetInReactNative("transform")).toEqual([]);
    expect(unsetInReactNative("opacity")).toBeNull();
  });

  it("say where a view lies, how it's scaled and how far it's turned", () => {
    expect(placeOf("translate(4px, -2px) rotate(6deg) scale(0.5, 2)")).toEqual([4, -2, 0.5, 2, 6]);
    expect(placeOf("translate(4px, 0) scale(0.5)")).toEqual([4, 0, 0.5, 0.5, 0]);
    expect(placeOf("")).toEqual([0, 0, 1, 1, 0]);
  });

  it("say whether a view is scaled from its corner", () => {
    expect(isFromCorner({ transformOrigin: "0 0" })).toBe(true);
    expect(isFromCorner({ transformOrigin: "0px 0px" })).toBe(true);
    expect(isFromCorner({ transformOrigin: "50% 50%" })).toBe(false);
    expect(isFromCorner({})).toBe(false);
  });
});
