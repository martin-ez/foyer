import { addDays, newId, puzzleOf, readPuzzle, type Slide, writePuzzle } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Halfway } from "../src/puzzle/halfway";
import { MadePuzzles } from "../src/puzzle/made-puzzles";
import { PretendBrowser } from "./pretend-browser";

const monday = "2026-12-28";
const [me, another] = [newId(), newId()];

let browser: PretendBrowser;
beforeEach(() => {
  browser = new PretendBrowser("/");
});

describe("a puzzle left halfway", () => {
  const plain = readPuzzle('{"n":3,"e":"><AB><BA><CC","s":"010011211"}');
  const slides: Slide[] = [{ axis: "row", line: 1, by: 2 }];
  const reopened = () => new Halfway(browser.load().halfwayPuzzle);

  it("goes on where it was that day, for the member who played it", () => {
    reopened().keep(monday, me, slides);
    expect(reopened().slidesOf(plain, monday, me)).toEqual(slides);
    expect(reopened().slidesOf(plain, monday, another)).toEqual([]);
    expect(reopened().slidesOf(plain, addDays(monday, 1), me)).toEqual([]);
  });

  it("is gone once its day is over, it's started over, or someone signs out", () => {
    const halfway = reopened();
    halfway.keep(monday, me, slides);
    halfway.goOnTo(monday);
    expect(halfway.slidesOf(plain, monday, me)).toEqual(slides);
    halfway.goOnTo(addDays(monday, 1));
    expect(browser.halfway).toBe("null");

    halfway.keep(monday, me, slides);
    halfway.keep(monday, me, []);
    expect(browser.halfway).toBe("null");

    halfway.keep(monday, me, slides);
    halfway.forget();
    expect(browser.halfway).toBe("null");
  });

  it.each([
    ["a row that isn't there", [{ axis: "row", line: 3, by: 1 }]],
    ["no way at all", [{ axis: "row", line: 0, by: 0 }]],
    ["something else", [null]],
    ["no list", "row"],
  ])("starts anew when what's kept has %s", (_, kept) => {
    browser.halfway = JSON.stringify({ memberId: me, day: monday, slides: kept });
    expect(reopened().slidesOf(plain, monday, me)).toEqual([]);
  });

  it("starts anew when the pin holds what's kept", () => {
    const pinned = readPuzzle('{"n":3,"e":"BB><CAA><><C","s":"001002122","pin":3}');
    reopened().keep(monday, me, slides);
    expect(reopened().slidesOf(pinned, monday, me)).toEqual([]);
  });
});

describe("the puzzles a device makes", () => {
  const reopened = () => new MadePuzzles(browser.load().madePuzzles);
  const week = Array.from({ length: 8 }, (_, after) => addDays(monday, after));
  const puzzlesOf = (days: string[]) =>
    Object.fromEntries(days.map((day) => [day, writePuzzle(puzzleOf(day))]));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("window", new EventTarget());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("makes those of today and the next seven days, and keeps them", () => {
    const made = reopened();
    made.makeFrom(monday);
    expect([...made.byDay.get().keys()]).toEqual([]);
    vi.runAllTimers();
    expect([...made.byDay.get().keys()]).toEqual(week);
    expect(JSON.parse(browser.puzzles ?? "")).toEqual(puzzlesOf(week));
    expect([...reopened().byDay.get().keys()]).toEqual(week);
  });

  it("makes only the last one of a day later, and lets go of the day before", () => {
    browser.puzzles = JSON.stringify(puzzlesOf(week));
    const made = reopened();
    made.makeFrom(addDays(monday, 1));
    expect([...made.byDay.get().keys()]).toEqual(week.slice(1));
    vi.runAllTimers();
    expect([...made.byDay.get().keys()]).toEqual([...week.slice(1), addDays(monday, 8)]);
  });

  it("makes the one someone is waiting for first, and keeps it while they need it", () => {
    const made = reopened();
    const [yesterday, tomorrow] = [addDays(monday, -1), addDays(monday, 1)];
    made.makeFrom(monday);
    const stop = made.want(yesterday);
    vi.runAllTimers();
    expect([...made.byDay.get().keys()]).toEqual([yesterday, ...week]);
    made.makeFrom(tomorrow);
    expect(made.byDay.get().has(yesterday)).toBe(true);
    expect(made.byDay.get().has(monday)).toBe(false);
    vi.runAllTimers();
    stop();
    made.makeFrom(addDays(monday, 2));
    expect(made.byDay.get().has(yesterday)).toBe(false);
  });

  it("stops making them", () => {
    const made = reopened();
    made.makeFrom(monday);
    made.stop();
    vi.runAllTimers();
    expect(made.byDay.get().size).toBe(0);
  });

  it("makes anew what it can't read", () => {
    const another = writePuzzle(puzzleOf(addDays(monday, 3)));
    const kept = ["{}", "{", 4, another];
    browser.puzzles = JSON.stringify(
      Object.fromEntries(kept.map((each, after) => [addDays(monday, after - 1), each])),
    );
    const made = reopened();
    expect(made.byDay.get().size).toBe(0);
    made.want(monday);
    vi.runAllTimers();
    expect(made.byDay.get().get(monday)).toEqual(puzzleOf(monday));
  });
});
