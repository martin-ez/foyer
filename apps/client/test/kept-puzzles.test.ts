import { addDays, newId, type Puzzle, readPuzzle, type Slide } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../src/puzzle/game";
import { Halfway, isLeft } from "../src/puzzle/halfway";
import { type MadeAhead, MadePuzzles, madeKey } from "../src/puzzle/made-puzzles";
import { fittingSlides } from "../src/puzzle/yarn/kept-yarn";
import { PretendBrowser } from "./pretend-browser";

const monday = "2026-12-28";
const [me, another] = [newId(), newId()];

const yarn: Pick<Game<Puzzle, readonly Slide[]>, "id" | "leftOf"> = {
  id: "yarn",
  leftOf: fittingSlides,
};

const guessTheDay: MadeAhead & Pick<Game<number, number>, "leftOf"> = {
  id: "hand-me-downs",
  *makePuzzle(day) {
    yield;
    return Number(day.slice(8));
  },
  writePuzzle: String,
  readPuzzle: (written, day) => (Number(written) === Number(day.slice(8)) ? Number(written) : null),
  leftOf: (puzzle, kept) => (typeof kept === "number" && kept !== puzzle ? kept : null),
};

const nameTheDay: MadeAhead = {
  id: "yarn",
  *makePuzzle(day) {
    yield;
    return day;
  },
  writePuzzle: (puzzle) => JSON.stringify(puzzle),
  readPuzzle: (written, day) => (JSON.parse(written) === day ? day : null),
};

let browser: PretendBrowser;
beforeEach(() => {
  browser = new PretendBrowser("/");
});

describe("puzzles left halfway", () => {
  const plain = readPuzzle('{"n":3,"e":"><AB><BA><CC","s":"010011211"}');
  const slides: Slide[] = [{ axis: "row", line: 1, by: 2 }];
  const mine = { memberId: me, day: monday };
  const reopened = () => new Halfway(browser.load().halfwayPuzzles);

  it("go on where they were that day, for the member who played them", () => {
    reopened().keep(yarn, mine, slides);
    expect(reopened().leftOf(yarn, plain, mine)).toEqual(slides);
    expect(reopened().leftOf(yarn, plain, { ...mine, memberId: another })).toBeNull();
    expect(reopened().leftOf(yarn, plain, { ...mine, day: addDays(monday, 1) })).toBeNull();
  });

  it("are kept for each game, and say which were started", () => {
    const halfway = reopened();
    const started = (of = mine) =>
      [yarn, guessTheDay].map(({ id }) => isLeft(halfway.boards.get(), id, of));
    halfway.keep(yarn, mine, slides);
    expect(started()).toEqual([true, false]);
    halfway.keep(guessTheDay, mine, 7);
    expect(started()).toEqual([true, true]);
    expect(started({ ...mine, memberId: another })).toEqual([false, false]);

    halfway.keep(yarn, mine, null);
    expect(started()).toEqual([false, true]);
    expect(reopened().leftOf(yarn, plain, mine)).toBeNull();
    expect(reopened().leftOf(guessTheDay, 28, mine)).toBe(7);
  });

  it("stay when another window leaves another game halfway", () => {
    const [one, other] = [reopened(), reopened()];
    one.keep(yarn, mine, slides);
    other.keep(guessTheDay, mine, 7);
    expect(reopened().leftOf(yarn, plain, mine)).toEqual(slides);
    expect(reopened().leftOf(guessTheDay, 28, mine)).toBe(7);
  });

  it("are gone once their day is over, or someone signs out", () => {
    const halfway = reopened();
    halfway.keep(yarn, mine, slides);
    halfway.keep(guessTheDay, mine, 7);
    halfway.goOnTo(monday);
    expect(halfway.leftOf(yarn, plain, mine)).toEqual(slides);
    halfway.goOnTo(addDays(monday, 1));
    expect(browser.halfway).toBe("{}");

    halfway.keep(yarn, mine, slides);
    halfway.forget();
    expect(browser.halfway).toBe("{}");
  });

  it("go on from what the device kept when Yarn was the only game", () => {
    browser.halfway = JSON.stringify({ ...mine, slides });
    expect(reopened().leftOf(yarn, plain, mine)).toEqual(slides);
    expect(isLeft(reopened().boards.get(), "yarn", mine)).toBe(true);
  });

  it.each([
    ["a row that isn't there", [{ axis: "row", line: 3, by: 1 }]],
    ["no way at all", [{ axis: "row", line: 0, by: 0 }]],
    ["something else", [null]],
    ["no list", "row"],
  ])("start Yarn anew when what's kept has %s", (_, left) => {
    browser.halfway = JSON.stringify({ yarn: { ...mine, left } });
    expect(reopened().leftOf(yarn, plain, mine)).toBeNull();
  });

  it("start Yarn anew when the pin holds what's kept", () => {
    const pinned = readPuzzle('{"n":3,"e":"BB><CAA><><C","s":"001002122","pin":3}');
    reopened().keep(yarn, mine, slides);
    expect(reopened().leftOf(yarn, pinned, mine)).toBeNull();
  });

  it.each(["null", "4", '"yarn"', "[1]", '{"yarn":null}'])(
    "are none when the device kept %s",
    (kept) => {
      browser.halfway = kept;
      expect(reopened().boards.get()).toEqual({});
    },
  );
});

describe("the puzzles a device makes", () => {
  const reopened = (games: MadeAhead[] = [nameTheDay, guessTheDay]) =>
    new MadePuzzles(browser.load().madePuzzles, games);
  const madeBy = (puzzles: MadePuzzles) => [...puzzles.made.get().keys()];
  const week = Array.from({ length: 8 }, (_, after) => addDays(monday, after));
  const ofDays = (days: string[]) =>
    days.flatMap((day) => [madeKey(nameTheDay, day), madeKey(guessTheDay, day)]);
  const written = (days: string[]) =>
    Object.fromEntries(
      days.flatMap((day) => [
        [madeKey(nameTheDay, day), JSON.stringify(day)],
        [madeKey(guessTheDay, day), String(Number(day.slice(8)))],
      ]),
    );

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("window", new EventTarget());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("makes today's of every game first, and then those of the next seven days, and keeps them", () => {
    const puzzles = reopened();
    puzzles.makeFrom(monday);
    expect(madeBy(puzzles)).toEqual([]);
    vi.runAllTimers();
    expect(madeBy(puzzles)).toEqual(ofDays(week));
    expect(JSON.parse(browser.puzzles ?? "")).toEqual(written(week));
    expect(madeBy(reopened())).toEqual(ofDays(week));
  });

  it("makes only those of the last day a day later, and lets go of the day before", () => {
    browser.puzzles = JSON.stringify(written(week));
    const puzzles = reopened();
    puzzles.makeFrom(addDays(monday, 1));
    expect(madeBy(puzzles)).toEqual(ofDays(week.slice(1)));
    vi.runAllTimers();
    expect(madeBy(puzzles)).toEqual(ofDays([...week.slice(1), addDays(monday, 8)]));
  });

  it("makes the one someone is waiting for first, and keeps it while they need it", () => {
    const puzzles = reopened();
    const [yesterday, tomorrow] = [addDays(monday, -1), addDays(monday, 1)];
    const wanted = madeKey(guessTheDay, yesterday);
    puzzles.makeFrom(monday);
    const stop = puzzles.want(guessTheDay, yesterday);
    vi.runAllTimers();
    expect(madeBy(puzzles)).toEqual([wanted, ...ofDays(week)]);
    puzzles.makeFrom(tomorrow);
    expect(madeBy(puzzles)).toContain(wanted);
    expect(madeBy(puzzles)).not.toContain(madeKey(guessTheDay, monday));
    vi.runAllTimers();
    stop();
    puzzles.makeFrom(addDays(monday, 2));
    expect(madeBy(puzzles)).not.toContain(wanted);
  });

  it("makes one that takes long a little at a time, going on from where it was", () => {
    let time = 0;
    vi.stubGlobal("performance", { now: () => time });
    const takesLong: MadeAhead = {
      ...nameTheDay,
      *makePuzzle(day) {
        for (let step = 0; step < 20; step++) {
          time += 5;
          yield;
        }
        return day;
      },
    };
    const puzzles = reopened([takesLong]);
    puzzles.want(takesLong, monday);
    vi.runOnlyPendingTimers();
    expect(madeBy(puzzles)).toEqual([]);
    vi.runAllTimers();
    expect(madeBy(puzzles)).toEqual([madeKey(takesLong, monday)]);
    expect(time).toBe(100);
  });

  it("waits for what a puzzle needs, then makes it and goes on with the others", async () => {
    let arrive = () => {};
    const words = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const waits = { ...guessTheDay, makePuzzle: afterWaiting(() => words) };
    const puzzles = reopened([waits, nameTheDay]);
    puzzles.makeFrom(monday);
    await goOn();
    await goOn();
    expect(madeBy(puzzles)).toEqual([]);

    puzzles.want(nameTheDay, monday);
    await goOn();
    expect(madeBy(puzzles)).toEqual([madeKey(nameTheDay, monday)]);

    arrive();
    for (const _ of week) await goOn();
    expect(madeBy(puzzles).toSorted()).toEqual(ofDays(week).toSorted());
  });

  it("tries again a while after what a puzzle needs couldn't be had", async () => {
    let tries = 0;
    const needs = () => {
      tries += 1;
      return tries < 3 ? Promise.reject(new Error("There's no connection")) : Promise.resolve();
    };
    const waits = { ...guessTheDay, makePuzzle: afterWaiting(needs) };
    const puzzles = reopened([waits]);
    puzzles.want(waits, monday);
    await goOn();
    await goOn();
    expect(madeBy(puzzles)).toEqual([]);
    await goOn();
    await goOn();
    expect(madeBy(puzzles)).toEqual([madeKey(guessTheDay, monday)]);
    expect(tries).toBe(3);
  });

  it("stops making them", () => {
    const puzzles = reopened();
    puzzles.makeFrom(monday);
    puzzles.stop();
    vi.runAllTimers();
    expect(madeBy(puzzles)).toEqual([]);
  });

  it("makes anew what it can't read, and what was kept when Yarn was the only game", () => {
    const later = addDays(monday, 3);
    browser.puzzles = JSON.stringify({
      [monday]: JSON.stringify(monday),
      [madeKey(nameTheDay, monday)]: "{",
      [madeKey(nameTheDay, addDays(monday, 1))]: 4,
      [madeKey(nameTheDay, addDays(monday, 2))]: JSON.stringify(later),
      [madeKey(guessTheDay, later)]: "1",
      "a game that's gone/2026-12-28": "28",
    });
    const puzzles = reopened();
    expect(madeBy(puzzles)).toEqual([]);
    puzzles.want(nameTheDay, monday);
    vi.runAllTimers();
    expect(puzzles.made.get().get(madeKey(nameTheDay, monday))).toBe(monday);
  });
});

async function goOn() {
  await new Promise(setImmediate);
  vi.runAllTimers();
}

function afterWaiting(needs: () => Promise<void>): MadeAhead["makePuzzle"] {
  return function* (day) {
    let isThere = false;
    const loaded = needs().then(() => {
      isThere = true;
    });
    while (!isThere) yield loaded;
    return Number(day.slice(8));
  };
}
