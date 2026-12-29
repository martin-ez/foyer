import { beforeEach, describe, expect, it } from "vitest";
import { monthFacts } from "../src/calendar/month-facts";
import { clock, lasting, on, PretendHousehold } from "./pretend-household";

const event = { task: false, position: "" };

let household: PretendHousehold;
beforeEach(() => {
  household = new PretendHousehold();
});

const weeks = (month = "2026-12-01") => monthFacts(household.view, clock, month);
const dayOf = (day: string) =>
  weeks()
    .flatMap(({ days }) => days)
    .find((each) => each.day === day);

describe("a day of the month", () => {
  it("names what's on, with what has no time first", () => {
    household.item("Dinner", { ...event, when: on("2026-12-24", "20:00") });
    household.item("Lunch", { ...event, when: on("2026-12-24", "13:00") });
    household.item("Clara’s birthday", { ...event, when: on("2026-12-24") });

    const { names = [] } = dayOf("2026-12-24") ?? {};

    expect(names.map(({ name, hasTime }) => [name, hasTime])).toEqual([
      ["Clara’s birthday", false],
      ["Lunch", true],
      ["Dinner", true],
    ]);
  });

  it("counts the tasks that only have a date, without those done", () => {
    const cards = household.item("Post the cards", { when: on("2026-12-22") });
    household.item("Pay the plumber", { when: on("2026-12-22") });
    expect(dayOf("2026-12-22")).toMatchObject({ names: [], toDo: 2 });

    household.tick(cards);

    expect(dayOf("2026-12-22")?.toDo).toBe(1);
  });

  it("names a task with a time, and shows it done", () => {
    const vet = household.item("Take the cat to the vet", { when: on("2026-12-22", "10:00") });
    household.tick(vet);

    expect(dayOf("2026-12-22")).toMatchObject({
      names: [{ name: "Take the cat to the vet", isDone: true }],
      toDo: 0,
    });
  });

  it("knows when each date of an event is over, and that a task only is once it's ticked", () => {
    household.item("Swimming", {
      ...event,
      when: on("2026-12-15", "17:00"),
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });
    household.item("Take the cat to the vet", { when: on("2026-12-14", "10:00") });

    const overAt = (day: string) => dayOf(day)?.names.map((named) => named.overAt);

    expect(overAt("2026-12-15")).toEqual(["2026-12-15T18:00"]);
    expect(overAt("2026-12-22")).toEqual(["2026-12-22T18:00"]);
    expect(overAt("2026-12-14")).toEqual([null]);
  });

  it("shows every date of what repeats, each leading to its own", () => {
    const swimming = household.item("Swimming", {
      ...event,
      when: on("2026-12-15", "17:00"),
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });

    const named = weeks()
      .flatMap(({ days }) => days)
      .filter(({ names }) => names.length > 0);

    expect(named.map(({ day }) => day)).toEqual(["2026-12-15", "2026-12-22", "2026-12-29"]);
    expect(new Set(named.map(({ names }) => names[0]?.place)).size).toBe(3);
    expect(named.every(({ names }) => names[0]?.place.includes(swimming))).toBe(true);
  });

  it("says whether it's in the month", () => {
    expect(dayOf("2026-11-30")?.isInMonth).toBe(false);
    expect(dayOf("2026-12-01")?.isInMonth).toBe(true);
  });
});

describe("the events of a person's other Google calendars", () => {
  it("are left out until they have the month show them", () => {
    household.otherCalendar("Ana’s work", {
      "Team lunch": on("2026-12-24", "14:00"),
      "Office closed": lasting("2026-12-24", "2026-12-28"),
    });
    household.item("Dinner", { ...event, when: on("2026-12-24", "20:00") });
    const shown = () => [
      ...(dayOf("2026-12-24")?.names ?? []).map(({ name }) => name),
      ...weeks().flatMap(({ bars }) => bars.map(({ name }) => name)),
    ];

    expect(shown()).toEqual(["Dinner"]);
    household.showOthersInMonth(false);
    expect(shown()).toEqual(["Dinner"]);
    household.showOthersInMonth(true);
    expect(shown()).toEqual(["Team lunch", "Dinner", "Office closed", "Office closed"]);
  });

  it("are over once they end, or once their day is", () => {
    household.showOthersInMonth(true);
    household.otherCalendar("Ana’s work", {
      "Team lunch": on("2026-12-24", "14:00"),
      "Office closed": on("2026-12-24"),
    });

    expect(dayOf("2026-12-24")?.names.map(({ name, overAt }) => [name, overAt])).toEqual([
      ["Office closed", "2026-12-25T00:00"],
      ["Team lunch", "2026-12-24T15:00"],
    ]);
  });

  it("are among a day's names by their time, in no space's colour", () => {
    household.showOthersInMonth(true);
    household.otherCalendar("Ana’s work", {
      "Team lunch": on("2026-12-24", "14:00"),
      "Office closed": on("2026-12-24"),
    });
    household.item("Dinner", { ...event, when: on("2026-12-24", "20:00") });
    household.item("Haircut", { ...event, when: on("2026-12-24", "10:00") });
    household.item("Clara’s birthday", { ...event, when: on("2026-12-24") });

    const { names = [], toDo } = dayOf("2026-12-24") ?? {};

    expect(names.map(({ name, hasTime, hue }) => [name, hasTime, hue])).toEqual([
      ["Clara’s birthday", false, "sage"],
      ["Office closed", false, null],
      ["Haircut", true, "sage"],
      ["Team lunch", true, null],
      ["Dinner", true, "sage"],
    ]);
    expect(toDo).toBe(0);
  });

  it("are bars beside what's Foyer's when they last several days", () => {
    household.showOthersInMonth(true);
    household.otherCalendar("Ana’s work", { "Office closed": lasting("2026-12-24", "2026-12-28") });
    household.item("Grandma", { ...event, when: lasting("2026-12-23", "2026-12-27") });

    const bars = weeks().flatMap(({ bars }) =>
      bars.map(({ name, hue, lane }) => [name, hue, lane]),
    );

    expect(bars).toEqual([
      ["Grandma", "sage", 0],
      ["Office closed", null, 1],
      ["Office closed", null, 0],
    ]);
  });
});

describe("something that lasts several days", () => {
  it("is a bar in each week it's in, and in no day's names", () => {
    household.item("Grandma", { ...event, when: lasting("2026-12-26", "2026-12-29") });

    const bars = weeks().map(({ bars }) => bars.map(({ name, from, to }) => [name, from, to]));

    expect(bars).toEqual([[], [], [], [["Grandma", 5, 6]], [["Grandma", 0, 1]]]);
    expect(dayOf("2026-12-26")).toMatchObject({ names: [], lanes: 1 });
    expect(dayOf("2026-12-25")?.lanes).toBe(0);
  });
});
