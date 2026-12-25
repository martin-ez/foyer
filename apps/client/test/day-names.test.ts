import { beforeEach, describe, expect, it, vi } from "vitest";
import { dayNamesIn, toDoIn } from "../src/calendar/day-names";

const monday = "2026-12-21";
const between = 7;

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  return () => vi.unstubAllGlobals();
});

describe("dayNamesIn", () => {
  const text = { weekDay: { fontSize: 20 }, inWeek: { fontSize: 10 } };
  const letter = 5.5;
  const number = 2 * 11 + between;
  const names = (room: number) => dayNamesIn(monday, room, between, text);

  it("says the days beside their numbers, with as many letters as fit", () => {
    expect(names(number + 3 * letter + 1)).toEqual({ letters: 3, isAbove: false });
    expect(names(number + 2 * letter + 1)).toEqual({ letters: 2, isAbove: false });
    expect(names(number + letter + 1)).toEqual({ letters: 1, isAbove: false });
  });

  it("says them above their numbers once not even a letter fits beside those", () => {
    expect(names(number + letter - 1)).toEqual({ letters: 3, isAbove: true });
    expect(names(2 * letter + 1)).toEqual({ letters: 2, isAbove: true });
  });

  it("always says the first letter", () => {
    expect(names(1)).toEqual({ letters: 1, isAbove: true });
  });
});

describe("toDoIn", () => {
  const letter = 5.5;
  const said = (counts: number[], room: number) =>
    toDoIn(counts, room, { inWeek: { fontSize: 10 } });

  it("says how many tasks each day has to do, and nothing of a day without any", () => {
    expect(said([1, 0, 6], 7 * letter)).toEqual(["1 to do", "", "6 to do"]);
  });

  it("says only how many on every day once one of them has no room for more", () => {
    expect(said([1, 0, 6], 7 * letter - 1)).toEqual(["1", "", "6"]);
    expect(said([1, 0, 12], 7 * letter)).toEqual(["1", "", "12"]);
  });
});
