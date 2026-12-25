import { describe, expect, it } from "vitest";
import { addRoom, isNamedOver, isOnlyCounted, type Room } from "../src/calendar/named-on-days";

const thursday = "2026-12-24";
const [task, event] = [{ task: true }, { task: false }];
const allDay = { starts: thursday, ends: "", timeZone: "" };
const atTen = { ...allDay, starts: `${thursday}T10:00`, ends: `${thursday}T11:00` };
const days = { ...allDay, ends: "2026-12-26" };
const month = { over: "month", day: thursday } as const;

function inMonthWith(room: Room, item: typeof task, when: typeof allDay): boolean {
  const leave = addRoom(thursday, room);
  const isNamed = isNamedOver(month, item, when);
  leave();
  return isNamed;
}

describe("a task on the calendar", () => {
  it("is only counted when all it has is one day", () => {
    expect(isOnlyCounted(task, allDay)).toBe(true);
    expect(isOnlyCounted(task, atTen)).toBe(false);
    expect(isOnlyCounted(task, days)).toBe(false);
    expect(isOnlyCounted(event, allDay)).toBe(false);
  });
});

describe("something let go of over the days", () => {
  it("is named at an hour, and on the list beside the hours of today", () => {
    expect(isNamedOver({ over: "hours", day: thursday }, task, atTen)).toBe(true);
    expect(isNamedOver({ over: "list", day: thursday }, task, allDay)).toBe(true);
  });

  it("is named in a day's heading unless it's a task that's only counted there", () => {
    const heading = { over: "heading", day: thursday } as const;
    expect(isNamedOver(heading, event, allDay)).toBe(true);
    expect(isNamedOver(heading, task, days)).toBe(true);
    expect(isNamedOver(heading, task, allDay)).toBe(false);
  });

  it("is named on a day of the month with room for it", () => {
    expect(inMonthWith("any", event, allDay)).toBe(true);
    expect(inMonthWith("any", task, atTen)).toBe(true);
    expect(inMonthWith("any", task, allDay)).toBe(false);
    expect(inMonthWith("lasting", event, allDay)).toBe(false);
  });

  it("is named across the month when it lasts several days, unless a month names nothing", () => {
    expect(inMonthWith("lasting", event, days)).toBe(true);
    expect(inMonthWith("none", event, days)).toBe(false);
  });

  it("isn't named on a day of the month that's no longer on the screen", () => {
    addRoom(thursday, "any")();
    expect(isNamedOver(month, event, allDay)).toBe(false);
  });
});
