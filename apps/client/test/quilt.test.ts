import { create } from "@bufbuild/protobuf";
import { addDays, change, changeTick, newId, solvePuzzle } from "@foyer/shared";
import { HabitSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { beforeEach, describe, expect, it } from "vitest";
import { dayFacts } from "../src/calendar/day-facts";
import { countSaid, habitFacts, numberOf, paintedCountOf } from "../src/habits/habit-facts";
import { countOf, namesTogether, quiltDayWords, quiltOf } from "../src/habits/quilt";
import {
  dayUnder,
  layQuilt,
  monthsOver,
  quiltOutlines,
  squareOf,
} from "../src/habits/quilt-layout";
import { clock, on, PretendHousehold } from "./pretend-household";

const { today } = clock;
const daysAgo = (days: number) => addDays(today, -days);

let household: PretendHousehold;
beforeEach(() => {
  household = new PretendHousehold();
});

function habit(title: string, ago: readonly number[], values = {}): string {
  const id = household.item(title, {
    parentId: household.habits,
    task: false,
    habit: create(HabitSchema, { colour: "slate" }),
    ...values,
  });
  household.make(...ago.map((days) => changeTick(id, daysAgo(days), true, today)));
  return id;
}

const endHabit = (itemId: string) =>
  household.make(change({ case: "habitSetEnded", value: { itemId, ended: true } }));

describe("the quilt of someone's habits", () => {
  it("has every habit they ever did, in the order they made them, deleted ones too", () => {
    habit("Read", [0]);
    const piano = habit("Piano", [4]);
    habit("Never done", []);
    habit("Stretch", [1]);
    endHabit(piano);
    expect(quiltOf(household.view, today).map(({ name }) => name)).toEqual([
      "Read",
      "Piano",
      "Stretch",
    ]);
  });

  it("has the daily puzzle first, from the first one they solve", () => {
    const puzzle = household.puzzle();
    habit("Read", [0, 1]);
    expect(quiltOf(household.view, today).map(({ name }) => name)).toEqual(["Read"]);
    household.make(solvePuzzle(puzzle, today, { squares: "012012012", slides: 3 }, today));
    const quilt = quiltOf(household.view, today);
    expect(quiltDayWords(quilt, today)).toBe("Tuesday 22 December: Daily puzzle and Read");
    const facts = habitFacts(household.view, puzzle, { day: today, today });
    expect(facts).toMatchObject({ name: "Daily puzzle", hue: "plum", icon: "puzzle" });
  });

  it("says a day with what was done on it", () => {
    habit("Read", [0, 1]);
    habit("", [0]);
    const quilt = quiltOf(household.view, today);
    expect(quiltDayWords(quilt, today)).toBe("Tuesday 22 December: Read and No name");
    expect(quiltDayWords(quilt, daysAgo(1))).toBe("Monday 21 December: Read");
    expect(quiltDayWords(quilt, daysAgo(2))).toBe("Sunday 20 December: nothing ticked");
  });

  it("counts a habit again once it's ticked", () => {
    const read = habit("Read", [1, 2]);
    expect(countOf(household.view, read, today)).toMatchObject({ days: 2, times: 2 });
    household.make(changeTick(read, today, true, today));
    expect(countOf(household.view, read, today)).toMatchObject({ days: 3, times: 3 });
  });

  it("puts names together as a sentence does", () => {
    expect(namesTogether([])).toBe("");
    expect(namesTogether(["Read"])).toBe("Read");
    expect(namesTogether(["Read", "Run", "Stretch"])).toBe("Read, Run and Stretch");
  });
});

describe("what a habit shows", () => {
  const facts = (id: string, day = today) => habitFacts(household.view, id, { day, today });

  it("is whether it was done on the day outlined, and when it was deleted", () => {
    const read = habit("Read", [3]);
    expect(facts(read)).toMatchObject({ name: "Read", hue: "slate", tickedBy: null });
    expect(facts(read, daysAgo(3))?.tickedBy).not.toBeNull();
    endHabit(read);
    expect(facts(read)?.deletedIn).toBe("December");
    expect(facts(newId())).toBeNull();
  });

  it("has its number from 2 on, in days or in weeks, whichever is higher", () => {
    const [once, daily, weekly] = [
      habit("Once", [0]),
      habit("Daily", [0, 1, 2]),
      habit("Weekly", [1, 8, 15]),
    ];
    expect(numberOf(household.view, once, today)).toBeNull();
    expect(numberOf(household.view, daily, today)).toMatchObject({ number: 3, unit: "days" });
    expect(numberOf(household.view, weekly, today)).toMatchObject({ number: 3, unit: "weeks" });
  });

  it("has paint from its first day on, while it's done today and goes on", () => {
    const [once, before, daily] = [
      habit("Once", [0]),
      habit("Before", [1, 2]),
      habit("Daily", [0, 1, 2]),
    ];
    const painted = (id: string) => paintedCountOf(household.view, id, today);
    expect(painted(once)).toMatchObject({ number: 1, reachesFurther: false });
    expect(painted(before)).toBeNull();
    expect(painted(daily)).toMatchObject({ number: 3, reachesFurther: true });
    expect(painted(daily)?.reach).toBeGreaterThan(painted(once)?.reach ?? 1);
    endHabit(daily);
    expect(painted(daily)).toBeNull();
  });

  it("knows how long it was kept up on every day of it", () => {
    const daily = habit("Daily", [0, 1, 2]);
    expect(facts(daily)?.number).toBe(3);
    expect(facts(daily, daysAgo(2))?.number).toBe(3);
    expect(facts(habit("Never", []))?.number).toBe(0);
  });

  it("says on its page what's beside the number, the other count, and how often in all", () => {
    const [read, run, once] = [
      habit("Read", [0, 1, 2, 3, 9, 40, 41]),
      habit("Run", [0, 1]),
      habit("Once", [0]),
    ];
    expect(countSaid(household.view, read, today)).toMatchObject({
      number: 4,
      says: "days, your longest yet",
      more: ["3 weeks in a row", "7 times in all"],
    });
    expect(countSaid(household.view, run, today)).toMatchObject({
      says: "days",
      more: ["2 times in all"],
    });
    expect(countSaid(household.view, once, today)).toBeNull();
  });
});

describe("a habit with a date", () => {
  const facts = (day: string) => dayFacts(household.view, clock, day);
  const daily = { when: on(daysAgo(2)), repeat: "FREQ=DAILY" };

  it("is something to do on each of its days, until it's ticked that day", () => {
    const run = habit("Run", [], daily);
    expect(facts(today)).toMatchObject({ tasks: 1, toDo: 1, names: [] });
    household.make(changeTick(run, today, true, today));
    expect(facts(today)).toMatchObject({ tasks: 1, toDo: 0 });
    expect(facts(addDays(today, 1))).toMatchObject({ tasks: 1, toDo: 1 });
  });

  it("leaves the calendar once it's deleted", () => {
    endHabit(habit("Run", [1], daily));
    expect(facts(today)).toMatchObject({ tasks: 0, toDo: 0 });
  });
});

describe("where the days of the quilt lie", () => {
  const layout = layQuilt(350, 21, today);

  it("puts 13 weeks across a phone, and as many as fit on wider pages", () => {
    expect(layout.side).toBeCloseTo(350 / 13);
    expect(layQuilt(640, 21, today).side).toBeCloseTo(640 / 24);
    expect(layout.first).toBe("2025-12-22");
  });

  it("finds a day from any place in its square", () => {
    for (const day of [layout.first, "2026-03-29", daysAgo(1), today]) {
      const { left, top, side } = squareOf(layout, day);
      expect(dayUnder(layout, { x: left + 1, y: top + 1 })).toBe(day);
      expect(dayUnder(layout, { x: left + side - 1, y: top + side - 1 })).toBe(day);
    }
  });

  it("finds none above the squares, under them, or after today", () => {
    const { left, top, side } = squareOf(layout, today);
    expect(dayUnder(layout, { x: left, y: 4 })).toBeNull();
    expect(dayUnder(layout, { x: left, y: layout.height + 4 })).toBeNull();
    expect(dayUnder(layout, { x: left, y: top + side * 1.5 })).toBeNull();
  });

  it("names each month over the week it starts in, but for one too close to the last", () => {
    const names = (between: number) => monthsOver(layout, between).map(({ name }) => name);
    expect(names(30)).toHaveLength(12);
    expect(names(30).slice(0, 2)).toEqual(["Jan", "Feb"]);
    expect(names(110).slice(0, 3)).toEqual(["Jan", "Mar", "Apr"]);
  });

  it("draws a day alone, shared, or with nothing in the colours it's given", () => {
    habit("Read", [0, 1]);
    habit("Run", [1]);
    const drawn = quiltOutlines(layout, quiltOf(household.view, today), (piece) =>
      piece ? piece.habit.name : "bare",
    );
    const pieces = Object.fromEntries(
      drawn.map(({ colour, outline }) => [colour, outline.split("Z").length - 1]),
    );
    expect(pieces).toEqual({ bare: 364, Read: 2, Run: 1 });
  });

  it.each([
    ["a colour of its own", "Fifth"],
    ["the first one's colour", "First"],
  ])("draws a fifth habit's piece over the others, in %s", (_, colour) => {
    for (const name of ["First", "Second", "Third", "Fourth"]) habit(name, [0]);
    habit("Fifth", [0, 1]);
    const drawn = quiltOutlines(layout, quiltOf(household.view, today), (piece) => {
      if (!piece) return "bare";
      return piece.habit.name === "Fifth" ? colour : piece.habit.name;
    });
    const last = drawn.at(-1);
    expect(last?.colour).toBe(colour);
    expect(last?.outline.split("Z")).toHaveLength(2);
  });

  describe("drawn again", () => {
    const pieces = (on = layout, colour = "slate") =>
      quiltOutlines(on, quiltOf(household.view, today), (piece) => (piece ? colour : "bare")).find(
        (drawn) => drawn.colour === colour,
      )?.outline;

    it("has the same pieces in other colours", () => {
      habit("Read", [1]);
      expect(pieces()?.split("Z")).toHaveLength(2);
      expect(pieces(layout, "plum")).toBe(pieces());
    });

    it("has a piece more once a day is ticked", () => {
      const read = habit("Read", [1]);
      expect(pieces()?.split("Z")).toHaveLength(2);
      household.make(changeTick(read, today, true, today));
      expect(pieces()?.split("Z")).toHaveLength(3);
    });

    it("moves its pieces where there's another room for it", () => {
      habit("Read", [1]);
      const before = pieces();
      expect(pieces(layQuilt(640, 21, today))).not.toBe(before);
    });
  });
});
