import { describe, expect, it } from "vitest";
import {
  framesOf,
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

  it("say where a view lies and how much it shows in each frame of a move", () => {
    const move = [
      { transform: "translate(8px, 0)", opacity: "0", offset: 0 },
      { transform: "translate(2px, 0)", opacity: "0.7", offset: 0.5 },
      { transform: "translate(0, 0)", opacity: "1", offset: 1 },
    ];
    expect(framesOf(move, 40)).toEqual({
      places: [8, 0, 1, 1, 0, 2, 0, 1, 1, 0, 0, 0, 1, 1, 0],
      shows: [0, 0.7, 1],
    });
    expect(framesOf([{ opacity: "0" }, { opacity: "1" }], 20)).toEqual({
      places: [],
      shows: [0, 1],
    });
  });

  it("fill in a move that only says where it starts, where it ends and its curve", () => {
    const { places, shows } = framesOf(
      [
        { transform: "translate(100px, 0)", easing: "cubic-bezier(0.2,0,0,1)" },
        { transform: "translate(0, 0)" },
      ],
      200,
    );
    const across = places.filter((_, index) => index % 5 === 0);
    expect(shows).toEqual([]);
    expect(across).toHaveLength(13);
    expect([across[0], across.at(-1)]).toEqual([100, 0]);
    expect(across[6]).toBeLessThan(30);
  });

  it("say whether a view is scaled from its corner", () => {
    expect(isFromCorner({ transformOrigin: "0 0" })).toBe(true);
    expect(isFromCorner({ transformOrigin: "0px 0px" })).toBe(true);
    expect(isFromCorner({ transformOrigin: "50% 50%" })).toBe(false);
    expect(isFromCorner({})).toBe(false);
  });
});
