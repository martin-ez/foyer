import { describe, expect, it } from "vitest";
import { lengthFrom, timeFrom } from "../../src/documents/writing/typed-time";

describe("timeFrom", () => {
  it.each([
    ["4:07pm", "16:07"],
    ["16.30", "16:30"],
    ["1630", "16:30"],
    ["9", "09:00"],
    ["12am", "00:00"],
    ["12 pm", "12:00"],
    [" 7:05 ", "07:05"],
  ])("reads %s", (typed, time) => {
    expect(timeFrom(typed)).toBe(time);
  });

  it.each(["", "25:00", "16:60", "13pm", "noon", "1:2"])("can't read %j", (typed) => {
    expect(timeFrom(typed)).toBeNull();
  });
});

describe("lengthFrom", () => {
  it.each([
    ["1h20", 80],
    ["1:20", 80],
    ["1 h 5 min", 65],
    ["90 min", 90],
    ["45", 45],
    ["2h", 120],
    ["1.5h", 90],
    ["2 hours", 120],
  ])("reads %s", (typed, minutes) => {
    expect(lengthFrom(typed)).toBe(minutes);
  });

  it.each(["", "0", "0h", "long", "-5"])("can't read %j", (typed) => {
    expect(lengthFrom(typed)).toBeNull();
  });
});
