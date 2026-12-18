import { describe, expect, it } from "vitest";
import { keyframesOf, styleAt, trackAt, valueOfRun } from "../src/design/moved-look";

const slide = { translateX: { at: [-1, 1], is: [-300, 300] } };
const out = { from: 0, to: -1, pace: { duration: 120, curve: "leave" as const } };

describe("trackAt", () => {
  it("follows a straight line between its points, and carries on past its ends", () => {
    const track = { at: [-1, 0, 1], is: [0, 1, 0] };

    expect(trackAt(track, -0.5)).toBe(0.5);
    expect(trackAt(track, 0)).toBe(1);
    expect(trackAt(track, 0.25)).toBe(0.75);
    expect(trackAt({ at: [0, 1], is: [0, 10] }, 2)).toBe(20);
  });
});

describe("styleAt", () => {
  it("writes a look's moves and opacity as CSS, and nothing it doesn't have", () => {
    expect(styleAt(slide, 0.5)).toEqual({ transform: "translateX(150px)" });
    expect(
      styleAt(
        {
          translateY: { at: [0, 1], is: [0, 40] },
          scale: { at: [0, 1], is: [1, 2] },
          opacity: { at: [0, 1], is: [1, 0] },
        },
        0.5,
      ),
    ).toEqual({ transform: "translateY(20px) scale(1.5)", opacity: "0.5" });
  });

  it("stretches a view's height alone", () => {
    expect(styleAt({ scaleY: { at: [0, 1], is: [0, 1] } }, 0.25)).toEqual({
      transform: "scaleY(0.25)",
    });
  });

  it("stretches a view's width and height apart, after moving it", () => {
    const look = {
      translateX: { at: [0, 1], is: [-100, 0] },
      scaleX: { at: [0, 1], is: [0.5, 1] },
      scaleY: { at: [0, 1], is: [0.5, 1] },
    };
    expect(styleAt(look, 0.5)).toEqual({
      transform: "translateX(-50px) scaleX(0.75) scaleY(0.75)",
    });
  });
});

describe("valueOfRun", () => {
  it("follows the pace's curve from where the move starts to where it ends", () => {
    const evenly = { from: 2, to: 4, pace: { duration: 100, curve: "even" as const } };
    const arriving = { ...evenly, pace: { duration: 100, curve: "arrive" as const } };

    expect(valueOfRun(evenly, 0)).toBe(2);
    expect(valueOfRun(evenly, 0.5)).toBe(3);
    expect(valueOfRun(arriving, 0.5)).toBeGreaterThan(3);
    expect(valueOfRun(evenly, 1.5)).toBe(4);
  });
});

describe("keyframesOf", () => {
  it("gives a keyframe for every screen frame of the move, from its start to its end", () => {
    const frames = keyframesOf(slide, out);

    expect(frames).toHaveLength(9);
    expect(frames[0]).toEqual({ transform: "translateX(0px)", offset: 0 });
    expect(frames.at(-1)).toEqual({ transform: "translateX(-300px)", offset: 1 });
  });

  it("starts partway when the move has already gone some way", () => {
    const frames = keyframesOf(slide, { ...out, pace: { duration: 120, curve: "even" } }, 0.5);

    expect(frames[0]).toEqual({ transform: "translateX(-150px)", offset: 0 });
    expect(frames.at(-1)).toEqual({ transform: "translateX(-300px)", offset: 1 });
    expect(frames).toHaveLength(5);
  });
});
