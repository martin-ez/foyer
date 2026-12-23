import { describe, expect, it } from "vitest";
import { type Motion, medianOf, motionsIn, type TraceEvent } from "../motion-checks/frames";

const page = 7;
const main = 1;
const compositor = 2;

function measure(name: string, from: number, to: number): TraceEvent[] {
  const event = { name, cat: "blink.user_timing", pid: page, tid: main, id2: { local: "0x55" } };
  return [
    { ...event, ph: "b", ts: from },
    { ...event, ph: "e", ts: to },
  ];
}

function frame(endsAt: number, state: string, pid = page): TraceEvent[] {
  const event = { name: "PipelineReporter", pid, tid: compositor, id2: { local: "0x1" } };
  return [
    { ...event, ph: "b", ts: endsAt - 10_000, args: { frame_reporter: { state } } },
    { ...event, ph: "e", ts: endsAt },
  ];
}

function onMain(name: string, ts: number, dur: number): TraceEvent {
  return { name, ph: "X", ts, dur, pid: page, tid: main };
}

function touch(type: string, ts: number): TraceEvent {
  return { ...onMain("EventDispatch", ts, 1_000), args: { data: { type } } };
}

const shown = "STATE_PRESENTED_ALL";
const idle = "STATE_NO_UPDATE_DESIRED";

describe("motionsIn", () => {
  it("measures each move from its touch to the frame that shows its last change", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_300_000),
      ...frame(1_050_000, shown),
      ...frame(1_067_000, "STATE_PRESENTED_PARTIAL"),
      ...frame(1_083_000, "STATE_DROPPED"),
      ...frame(1_150_000, shown),
      ...frame(1_310_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({
        response: 50,
        duration: 300,
        shown: 4,
        dropped: 1,
        longestGap: 160,
      }),
    ]);
  });

  it("leaves out frames with nothing to draw, other processes' frames and later frames", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_100_000),
      ...frame(1_016_000, shown),
      ...frame(1_033_000, "STATE_NO_UPDATE_DESIRED"),
      ...frame(1_050_000, "STATE_DROPPED", 99),
      ...frame(1_400_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({ shown: 1, dropped: 0, longestGap: 0 }),
    ]);
  });

  it("leaves out of its stutters the pauses where nothing needed drawing", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_400_000),
      ...frame(1_016_000, shown),
      ...frame(1_033_000, "STATE_NO_UPDATE_DESIRED"),
      ...frame(1_300_000, shown),
      ...frame(1_340_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({ shown: 3, longestGap: 40 }),
    ]);
  });

  it("counts frames dropped right after a pause as a stutter", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_400_000),
      ...frame(1_016_000, shown),
      ...frame(1_200_000, idle),
      ...frame(1_220_000, "STATE_DROPPED"),
      ...frame(1_237_000, "STATE_DROPPED"),
      ...frame(1_330_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([expect.objectContaining({ longestGap: 120 })]);
  });

  it("counts long tasks as a stutter, though Chrome reports the frames meanwhile as idle", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_600_000),
      ...frame(1_016_000, shown),
      ...frame(1_033_000, idle),
      onMain("RunTask", 1_040_000, 250_000),
      ...frame(1_060_000, idle),
      onMain("RunTask", 1_291_000, 240_000),
      ...frame(1_310_000, idle),
      ...frame(1_550_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([expect.objectContaining({ longestGap: 510 })]);
  });

  it("leaves out of its stutters a long task while nothing needed drawing", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_600_000),
      ...frame(1_016_000, shown),
      onMain("RunTask", 1_020_000, 100_000),
      ...frame(1_040_000, idle),
      ...frame(1_500_000, shown),
      ...frame(1_517_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([expect.objectContaining({ longestGap: 17 })]);
  });

  it("leaves out of its stutters a short task after a pause, before the next frame was wanted", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_300_000),
      ...frame(1_016_000, shown),
      ...frame(1_033_000, idle),
      onMain("RunTask", 1_150_000, 49_000),
      ...frame(1_220_000, shown),
      ...frame(1_237_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([expect.objectContaining({ longestGap: 17 })]);
  });

  it("gives the wait for the first frame as its response, and not as a stutter", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_300_000),
      onMain("RunTask", 1_002_000, 190_000),
      ...frame(1_100_000, "STATE_DROPPED"),
      ...frame(1_200_000, shown),
      ...frame(1_217_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({ response: 200, longestGap: 17 }),
    ]);
  });

  it("counts the response of a move that starts with a hold from the end of the hold", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_900_000),
      touch("pointerdown", 1_010_000),
      ...frame(1_050_000, shown),
      ...frame(1_380_000, shown),
      ...frame(1_450_000, shown),
      ...frame(1_467_000, shown),
    ];

    expect(motionsIn(events, "motion #", 380)).toEqual([
      expect.objectContaining({ response: 60, duration: 890, shown: 4 }),
    ]);
  });

  it("counts the response until the last change when nothing is shown after the hold", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_900_000),
      touch("pointerdown", 1_010_000),
      ...frame(1_050_000, shown),
    ];

    expect(motionsIn(events, "motion #", 380)).toEqual([
      expect.objectContaining({ response: 510 }),
    ]);
  });

  it("starts at the finger's touch, whatever was shown while the check got ready for it", () => {
    const events = [
      touch("pointerdown", 900_000),
      ...measure("motion #1", 1_000_000, 1_300_000),
      ...frame(1_030_000, shown),
      touch("pointerup", 1_065_000),
      touch("pointerdown", 1_060_000),
      ...frame(1_240_000, shown),
      ...frame(1_257_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({ response: 180, duration: 240, shown: 2, longestGap: 17 }),
    ]);
  });

  it.each(["pointerdown", "pointermove", "keydown"])("starts at the %s that starts it", (type) => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_300_000),
      touch("pointerover", 1_020_000),
      touch(type, 1_060_000),
      ...frame(1_240_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({ response: 180, duration: 240 }),
    ]);
  });

  it("gives the main thread's longest task and its work while each move runs", () => {
    const events = [
      ...measure("motion #1", 1_000_000, 1_300_000),
      ...frame(1_016_000, shown),
      onMain("RunTask", 1_100_000, 40_000),
      onMain("FunctionCall", 1_100_000, 30_000),
      onMain("Layout", 1_130_000, 5_000),
      onMain("RunTask", 2_000_000, 90_000),
      onMain("FunctionCall", 2_000_000, 90_000),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({
        longestTask: 40,
        work: { script: 30, style: 0, layout: 5, paint: 0, gc: 0 },
      }),
    ]);
  });

  it("tells moves apart in the order they were made, though Chrome reuses their ids", () => {
    const events = [
      ...measure("motion #2", 2_000_000, 2_100_000),
      ...measure("motion #1", 1_000_000, 1_200_000),
      ...frame(1_020_000, shown),
      ...frame(2_030_000, shown),
    ];

    expect(motionsIn(events, "motion #")).toEqual([
      expect.objectContaining({ duration: 200, response: 20 }),
      expect.objectContaining({ duration: 100, response: 30 }),
    ]);
  });

  it("finds no moves in a trace without them", () => {
    expect(motionsIn(frame(1_000_000, shown), "motion #")).toEqual([]);
  });
});

describe("medianOf", () => {
  const withGap = (longestGap: number): Motion => ({
    response: 0,
    duration: 0,
    shown: 0,
    dropped: 0,
    longestGap,
    longestTask: 0,
    work: { script: 0, style: 0, layout: 0, paint: 0, gc: 0 },
  });
  const gapOf = ({ longestGap }: Motion) => longestGap;

  it("gives the median of what each time it was made has", () => {
    expect(medianOf([withGap(90), withGap(20), withGap(30)], gapOf)).toBe(30);
  });

  it("gives the higher of the middle two when the move was made an even number of times", () => {
    expect(medianOf([withGap(40), withGap(10), withGap(20), withGap(30)], gapOf)).toBe(30);
  });

  it("gives 0 for a move that wasn't made", () => {
    expect(medianOf([], gapOf)).toBe(0);
  });
});
