import { beforeEach, describe, expect, it } from "vitest";
import {
  dayFacts,
  daysFacts,
  daysOfMonthFacts,
  eventsOfDay,
  tasksOfToday,
  todayFacts,
} from "../src/calendar/day-facts";
import { eventCardOf } from "../src/calendar/other-events";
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

    expect(facts("2026-12-22").hours).toMatchObject([{ isToCome: false }]);
    expect(facts("2026-12-23").hours).toMatchObject([{ isToCome: true }]);
  });

  it("knows when what isn't ticked is over", () => {
    household.item("Dentist", { ...event, when: on("2026-12-22", "09:00") });
    household.item("Bins", { when: on("2026-12-22", "19:00") });
    household.item("Clara’s birthday", { ...event, when: on("2026-12-22") });
    household.otherCalendar("Ana’s work", { Standup: on("2026-12-22", "08:00") });

    const { names, hours } = facts("2026-12-22");

    expect([...names, ...hours].map(({ name, overAt }) => [name, overAt])).toEqual([
      ["Clara’s birthday", "2026-12-23T00:00"],
      ["Standup", "2026-12-22T09:00"],
      ["Dentist", "2026-12-22T10:00"],
      ["Bins", null],
    ]);
  });

  it("knows when something is over by the clock here", () => {
    const when = { ...on("2026-12-22", "09:00"), timeZone: "Europe/London" };
    household.item("Call with London", { ...event, when });

    expect(facts("2026-12-22").hours).toMatchObject([{ overAt: "2026-12-22T11:00" }]);
  });
});

describe("the events of a person's other Google calendars", () => {
  const work = "Ana’s work";

  it("share the hours with what's Foyer's", () => {
    household.item("Haircut", { ...event, when: on("2026-12-23", "17:00") });
    household.otherCalendar(work, { "Call with Lisbon": on("2026-12-23", "16:30") });

    expect(facts("2026-12-23").hours).toMatchObject([
      { name: "Call with Lisbon", at: 990, minutes: 60, column: 0, columns: 2 },
      { name: "Haircut", at: 1020, minutes: 60, column: 1, columns: 2 },
    ]);
  });

  it("are named above the hours after what's Foyer's when they have no time", () => {
    household.otherCalendar(work, {
      "Office closed": lasting("2026-12-22", "2026-12-24"),
      "Team day": on("2026-12-23"),
    });
    household.item("Grandma visiting", { ...event, when: lasting("2026-12-22", "2026-12-24") });

    expect(facts("2026-12-23").names.map(({ name, which }) => [name, which])).toEqual([
      ["Grandma visiting", "day 2 of 3"],
      ["Team day", ""],
      ["Office closed", "day 2 of 3"],
    ]);
  });

  it("don't count as something to do", () => {
    household.otherCalendar(work, { "Team day": on("2026-12-23") });

    expect(facts("2026-12-23")).toMatchObject({ tasks: 0, toDo: 0 });
  });

  it("start the hours early enough to show them", () => {
    household.otherCalendar(work, { Flight: on("2026-12-23", "05:40") });

    expect(facts("2026-12-23").firstHour).toBe(5);
  });

  it("say in one go what they are, when, and which calendar they're from", () => {
    household.otherCalendar(work, {
      "Call with Lisbon": on("2026-12-23", "17:30"),
      "": on("2026-12-23"),
    });

    const { names, hours } = facts("2026-12-23");

    expect([...names, ...hours].map(({ spoken }) => spoken)).toEqual([
      "No name, from Ana’s work calendar",
      "Call with Lisbon, 17:30 to 18:30, from Ana’s work calendar",
    ]);
  });

  it("say on their card when they are, and lead to Google Calendar on the day they start", () => {
    household.otherCalendar(work, {
      "Call with Lisbon": on("2027-01-05", "17:30"),
      "Team day": on("2027-01-05"),
      "Office closed": lasting("2027-01-04", "2027-01-06"),
    });

    const { names, hours } = facts("2027-01-05");
    const day = "https://calendar.google.com/calendar/r/day/2027/1";

    expect([...hours, ...names]).toMatchObject([
      { when: "Tue 5 Jan, 17:30 to 18:30", address: `${day}/5` },
      { when: "Tue 5 Jan, all day", address: `${day}/5` },
      { when: "Mon 4 to Wed 6 Jan, all day", address: `${day}/4` },
    ]);
  });

  it.each([
    ["Football", "Football calendar"],
    ["Work Calendar", "Work Calendar"],
    ["ana@example.com", "ana@example.com"],
  ])("call the calendar Google names %s %s", (name, calendar) => {
    household.otherCalendar(name, { Match: on("2026-12-23") });

    expect(facts("2026-12-23").names).toMatchObject([{ calendar }]);
  });

  it("are on the day the clock here shows, when their time is another time zone's", () => {
    const when = { ...on("2026-12-23", "22:30"), timeZone: "America/New_York" };
    household.otherCalendar(work, { "Call with New York": when });

    expect(facts("2026-12-23").hours).toEqual([]);
    expect(facts("2026-12-24").hours).toMatchObject([{ hours: "4:30 to 5:30" }]);
  });
});

describe("days side by side", () => {
  const days = ["2026-12-22", "2026-12-23", "2026-12-24"];
  const several = () => daysFacts(household.view, clock, days);

  it("each have what's on them, with when it starts", () => {
    household.item("Haircut", { ...event, when: on("2026-12-23", "16:00") });
    household.item("Clara’s birthday", { ...event, when: on("2026-12-24") });
    household.item("Buy bread", { when: on("2026-12-24") });

    expect(several().days).toMatchObject([
      { day: "2026-12-22", hours: [], names: [], toDo: 0 },
      { day: "2026-12-23", hours: [{ name: "Haircut", starts: "16:00" }], names: [], toDo: 0 },
      { day: "2026-12-24", hours: [], names: [{ name: "Clara’s birthday" }], toDo: 1 },
    ]);
  });

  it("keep what lasts more than one apart, with all its days, Google's after Foyer's", () => {
    household.otherCalendar("Ana’s work", { "Office closed": lasting("2026-12-24", "2027-01-02") });
    household.item("Cabin", {
      ...event,
      when: { ...lasting("2026-12-20T09:00", "2026-12-22T18:00"), timeZone: clock.timeZone },
    });

    const { days: each, lasting: long } = several();

    expect(long).toMatchObject([
      { name: "Cabin", first: "2026-12-20", last: "2026-12-22", starts: "9:00" },
      { name: "Office closed", first: "2026-12-24", last: "2027-01-02", starts: "" },
    ]);
    expect(each.flatMap(({ names }) => names)).toEqual([]);
  });

  it("have events from other Google calendars in a month only if the member wants them there", () => {
    household.otherCalendar("Ana’s work", {
      "Call with Lisbon": on("2026-12-23", "17:30"),
      "Team day": on("2026-12-23"),
      "Office closed": lasting("2026-12-24", "2027-01-02"),
    });
    household.item("Haircut", { ...event, when: on("2026-12-23", "16:00") });
    const namesIn = (facts: typeof daysFacts) => {
      const { days: each, lasting: long } = facts(household.view, clock, days);
      return [...each.flatMap(({ names, hours }) => [...names, ...hours]), ...long].map(
        ({ name }) => name,
      );
    };
    const all = ["Team day", "Haircut", "Call with Lisbon", "Office closed"];

    expect(namesIn(daysFacts)).toEqual(all);
    expect(namesIn(daysOfMonthFacts)).toEqual(["Haircut"]);
    household.showOthersInMonth(true);
    expect(namesIn(daysOfMonthFacts)).toEqual(all);
  });
});

describe("the events of a day in its list", () => {
  it("say when they are that day and whose they are, those at an hour first", () => {
    household.otherCalendar("Ana’s work", {
      "Office closed": lasting("2026-12-22", "2026-12-24"),
      "Team day": on("2026-12-23"),
      "Call with Lisbon": on("2026-12-23", "17:30"),
    });

    const events = eventsOfDay(household.view, clock, "2026-12-23");

    expect(events.map(({ name, says }) => [name, says])).toEqual([
      ["Call with Lisbon", ["17:30 to 18:30", "Ana’s work calendar"]],
      ["Team day", ["Ana’s work calendar"]],
      ["Office closed", ["Day 2 of 3", "Ana’s work calendar"]],
    ]);
  });
});

describe("the card of an event", () => {
  it("says all there is of it, until it's gone", () => {
    household.otherCalendar("Ana’s work", { "Call with Lisbon": on("2026-12-23", "17:30") });
    const [{ place = "" } = {}] = eventsOfDay(household.view, clock, "2026-12-23");

    expect(eventCardOf(household.view, clock, place)).toMatchObject({
      name: "Call with Lisbon",
      calendar: "Ana’s work calendar",
      from: "Ana’s work",
    });
    expect(eventCardOf(household.view, clock, "gone")).toBeNull();
  });
});

describe("the hours of Today", () => {
  const waiting = () => tasksOfToday(household.view, clock).map(({ item }) => item.title);

  it("count the late tasks among those to do, even with a time, the oldest first", () => {
    household.item("Buy bread", { when: on(clock.today) });
    household.item("Call the plumber", { when: on("2026-12-21", "10:00") });
    const books = household.item("Take back the books", { when: on("2026-12-19") });

    expect(waiting()).toEqual(["Take back the books", "Call the plumber", "Buy bread"]);
    expect(todayFacts(household.view, clock)).toMatchObject({ tasks: 3, toDo: 3, hours: [] });
    expect(facts(clock.today)).toMatchObject({ tasks: 1, toDo: 1 });

    household.tick(books);
    expect(todayFacts(household.view, clock)).toMatchObject({ tasks: 3, toDo: 2 });
  });

  it("have what's at a time today, or named on it, where the calendar's day does", () => {
    household.item("Dentist", { when: on(clock.today, "09:00") });
    household.item("Grandma visiting", { ...event, when: lasting("2026-12-21", "2026-12-24") });
    household.item("Clara’s birthday", { ...event, when: on(clock.today) });

    expect(waiting()).toEqual([]);
    expect(todayFacts(household.view, clock)).toEqual(facts(clock.today));
  });
});
