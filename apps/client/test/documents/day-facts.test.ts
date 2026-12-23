import { beforeEach, describe, expect, it } from "vitest";
import { dayFacts } from "../../src/documents/calendar/day-facts";
import { clock, lasting, on, PretendHousehold } from "./pretend-household";

const event = { task: false, position: "" };

let household: PretendHousehold;
beforeEach(() => {
  household = new PretendHousehold();
});

const facts = (day: string) => dayFacts(household.view, clock, day);

describe("a day of the calendar", () => {
  it("has what has a time at its hour, for as long as it lasts", () => {
    household.item("Sofa delivery", { ...event, when: on("2026-12-23", "15:30") });

    expect(facts("2026-12-23").hours).toMatchObject([
      { name: "Sofa delivery", at: 930, minutes: 60, hours: "15:30 to 16:30" },
    ]);
  });

  it("names what has no time above the hours, saying which of its days it is", () => {
    household.item("Grandma visiting", { ...event, when: lasting("2026-12-22", "2026-12-24") });
    household.item("Clara’s birthday", { ...event, when: on("2026-12-23") });

    expect(facts("2026-12-23").names.map(({ name, which }) => [name, which])).toEqual([
      ["Clara’s birthday", ""],
      ["Grandma visiting", "day 2 of 3"],
    ]);
  });

  it("counts the tasks with only that day, and those still to do", () => {
    const bread = household.item("Buy bread", { when: on("2026-12-23") });
    household.item("Wrap the presents", { when: on("2026-12-23") });
    household.tick(bread);

    expect(facts("2026-12-23")).toMatchObject({ tasks: 2, toDo: 1, names: [], hours: [] });
  });

  it("starts early enough to show the first thing on", () => {
    household.item("Flight", { ...event, when: on("2026-12-23", "05:40") });

    expect(facts("2026-12-23").firstHour).toBe(5);
    expect(facts("2026-12-24").firstHour).toBe(7);
  });

  it("says in one go what something is, when, that it repeats and where it's from", () => {
    household.item("Swimming", {
      ...event,
      when: on("2026-12-22", "17:00"),
      repeat: "FREQ=WEEKLY;BYDAY=TU",
    });
    household.item("", { ...event, when: on("2026-12-22", "19:00") });

    expect(facts("2026-12-22").hours.map(({ spoken }) => spoken)).toEqual([
      "Swimming, 17:00 to 18:00, every Tuesday, Home",
      "No name, 19:00 to 20:00, Home",
    ]);
  });

  it("knows the later dates of a task that repeats aren't to do yet", () => {
    household.item("Water the plants", {
      when: on("2026-12-22", "09:00"),
      repeat: "FREQ=DAILY",
    });

    expect(facts("2026-12-22").hours[0]?.isToCome).toBe(false);
    expect(facts("2026-12-23").hours[0]?.isToCome).toBe(true);
  });
});
