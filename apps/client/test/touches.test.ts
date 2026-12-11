import type { GestureResponderEvent } from "react-native";
import { describe, expect, it } from "vitest";
import { fingerOf } from "../src/design/touches";

type Touch = {
  touchActive: boolean;
  startPageX: number;
  startPageY: number;
  startTimeStamp: number;
  currentPageX: number;
  currentPageY: number;
};

function touchEvent(
  touches: Touch[],
  single: number,
  nativeEvent = { pageX: 0, pageY: 0, timestamp: 0 },
) {
  return {
    touchHistory: { touchBank: touches, indexOfSingleActiveTouch: single },
    nativeEvent,
  } as unknown as GestureResponderEvent;
}

const touch = (at: Partial<Touch> = {}): Touch => ({
  touchActive: true,
  startPageX: 10,
  startPageY: 20,
  startTimeStamp: 100,
  currentPageX: 15,
  currentPageY: 50,
  ...at,
});

describe("the finger of a touch", () => {
  it("says where and when it touched, and how far it has moved since", () => {
    expect(fingerOf(touchEvent([touch()], 0))).toEqual({ x: 10, y: 20, since: 100, dx: 5, dy: 30 });
  });

  it("is the finger still touching, when another has lifted", () => {
    const lifted = touch({ touchActive: false, startPageX: 300 });
    expect(fingerOf(touchEvent([lifted, touch()], -1))).toEqual({
      x: 10,
      y: 20,
      since: 100,
      dx: 5,
      dy: 30,
    });
  });

  it("is where the event is, not yet moved, without a touch to go by", () => {
    const event = touchEvent([], -1, { pageX: 40, pageY: 60, timestamp: 7 });
    expect(fingerOf(event)).toEqual({ x: 40, y: 60, since: 7, dx: 0, dy: 0 });
  });
});
