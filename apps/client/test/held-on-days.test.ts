import { describe, expect, it } from "vitest";
import {
  carriedTo,
  type DayPlace,
  drawnFrom,
  goesToDay,
  type HeldOnDays,
  type HeldThing,
  heldAtHour,
  isOverDays,
  isSamePlace,
  lookOfHeld,
  placeForRow,
  rowOver,
  type Taken,
  takenAt,
  whenHeldOn,
} from "../src/calendar/held-on-days";

const timeZone = "Europe/Madrid";
const [tuesday, wednesday, thursday, friday, saturday] = [22, 23, 24, 25, 26].map(
  (day) => `2026-12-${day}`,
) as [string, string, string, string, string];
const hours = (day: string, at: number): DayPlace => ({ over: "hours", day, at });
const heading = (day: string): DayPlace => ({ over: "heading", day });
const month = (day: string): DayPlace => ({ over: "month", day });

const swimming: HeldThing = {
  id: "swimming",
  place: "swimming 2026-12-22",
  occurrence: tuesday,
  when: { starts: `${tuesday}T17:00`, ends: `${tuesday}T18:30`, timeZone },
  name: "Swimming",
  hue: "sage",
  minutes: 90,
  on: { at: 1020, lies: { left: "0%", right: "50%", marginLeft: 2, marginRight: 2 } },
  first: tuesday,
  last: tuesday,
};
const visit: HeldThing = {
  ...swimming,
  place: "visit",
  occurrence: "",
  when: { starts: tuesday, ends: thursday, timeZone: "" },
  on: null,
  last: thursday,
};
const bread: HeldThing = {
  ...swimming,
  place: "bread",
  occurrence: "",
  when: { starts: tuesday, ends: "", timeZone: "" },
  minutes: 60,
  on: null,
};

function carried(taken: Taken, place: DayPlace): HeldOnDays {
  const held = carriedTo(taken, place);
  if (!held) throw new Error(`It can't go to ${place.over}.`);
  return held;
}
const droppedOn = (thing: HeldThing, from: DayPlace, to: DayPlace) =>
  whenHeldOn(carried(takenAt(thing, "moves", from), to), timeZone);
const endedOn = (thing: HeldThing, from: DayPlace, to: DayPlace) =>
  whenHeldOn(carried(takenAt(thing, "ends", from), to), timeZone);

describe("something moved over the days", () => {
  it("goes to another hour in steps of 15 minutes, held where someone took it", () => {
    expect(droppedOn(swimming, hours(tuesday, 1050), hours(thursday, 637))).toEqual({
      starts: `${thursday}T10:00`,
      ends: `${thursday}T11:30`,
      timeZone,
    });
  });

  it("loses its time on a day's heading", () => {
    expect(droppedOn(swimming, hours(tuesday, 1050), heading(wednesday))).toEqual({
      starts: wednesday,
      ends: "",
      timeZone: "",
    });
  });

  it("keeps its time on a day of the month", () => {
    expect(droppedOn(swimming, month(tuesday), month(friday))).toEqual({
      starts: `${friday}T17:00`,
      ends: `${friday}T18:30`,
      timeZone,
    });
  });

  it("gets a time at the half hours when it had none", () => {
    expect(droppedOn(bread, heading(tuesday), hours(wednesday, 640))).toEqual({
      starts: `${wednesday}T10:30`,
      ends: `${wednesday}T11:30`,
      timeZone: "",
    });
  });

  it("stays fixed in the time zone it was fixed in, at the hour it's dropped at", () => {
    const newYork = "America/New_York";
    const when = { starts: `${tuesday}T11:00`, ends: `${tuesday}T12:30`, timeZone: newYork };
    const call = { ...swimming, when };

    expect(droppedOn(call, hours(tuesday, 1050), hours(thursday, 637))).toEqual({
      starts: `${thursday}T04:00`,
      ends: `${thursday}T05:30`,
      timeZone: newYork,
    });
    expect(endedOn(call, hours(tuesday, 1105), hours(tuesday, 1140))).toEqual({
      starts: `${tuesday}T11:00`,
      ends: `${tuesday}T13:00`,
      timeZone: newYork,
    });
  });

  it("goes to the day itself when it can't be at an hour", () => {
    const bill = { ...bread, isTimeless: true };

    const held = carried(takenAt(bill, "moves", heading(tuesday)), hours(friday, 640));

    expect(goesToDay(held, friday)).toBe(true);
    expect(whenHeldOn(held, timeZone)).toMatchObject({ starts: friday });
  });

  it("takes all its days along when it lasts several, held by the one someone took", () => {
    expect(droppedOn(visit, heading(wednesday), heading(saturday))).toEqual({
      starts: friday,
      ends: "2026-12-27",
      timeZone: "",
    });
    expect(droppedOn(visit, heading(wednesday), hours(saturday, 600))).toMatchObject({
      starts: friday,
    });
  });
});

describe("the end of something moved over the days", () => {
  it("is where someone holds its edge", () => {
    expect(endedOn(swimming, hours(tuesday, 1105), hours(tuesday, 1140))).toMatchObject({
      starts: `${tuesday}T17:00`,
      ends: `${tuesday}T19:00`,
    });
  });

  it("stays where it was away from the hours", () => {
    const taken = takenAt(swimming, "ends", hours(tuesday, 1110));

    expect(carriedTo(taken, heading(tuesday))).toBeNull();
  });

  it("is another day for what lasts several, down to a single one", () => {
    expect(endedOn(visit, heading(thursday), heading(friday))).toMatchObject({
      starts: tuesday,
      ends: friday,
    });
    expect(endedOn(visit, heading(thursday), heading("2026-12-20"))).toMatchObject({
      starts: tuesday,
      ends: "",
    });
  });
});

describe("something drawn on the days", () => {
  it("is from the quarter of an hour someone pressed to where they are, either way", () => {
    const taken = drawnFrom(hours(friday, 755));

    expect(carried(taken, hours(friday, 840))).toMatchObject({ at: 750, minutes: 90 });
    expect(carried(taken, hours(friday, 690))).toMatchObject({ at: 690, minutes: 60 });
    expect(carried(taken, hours(friday, 756))).toMatchObject({ at: 750, minutes: 15 });
  });

  it("is over whole days from a day's heading or the month, either way", () => {
    const held = carried(drawnFrom(heading(wednesday)), heading(friday));

    expect(held).toMatchObject({ day: wednesday, last: friday, at: null });
    expect(isOverDays(held)).toBe(true);
    expect(carried(drawnFrom(month(friday)), month(tuesday))).toMatchObject({
      day: tuesday,
      last: friday,
    });
  });

  it("isn't something that moved", () => {
    expect(whenHeldOn(drawnFrom(hours(friday, 600)).held, timeZone)).toBeNull();
  });
});

describe("what the days show of what's held", () => {
  it("is at its hour, on the day it's over", () => {
    const held = carried(takenAt(swimming, "moves", hours(tuesday, 1020)), hours(friday, 600));

    expect(heldAtHour(held, tuesday)).toBeNull();
    expect(heldAtHour(held, friday)).toMatchObject({
      at: 600,
      minutes: 90,
      lies: null,
      thing: { name: "Swimming" },
    });
  });

  it("lies as it did for as long as it's where it was", () => {
    const { held } = takenAt(swimming, "ends", hours(tuesday, 1110));

    expect(heldAtHour(held, tuesday)).toMatchObject({ lies: swimming.on?.lies, sized: true });
  });

  it("is on the day itself over its heading, unless it lasts several", () => {
    const over = (thing: HeldThing) =>
      carried(takenAt(thing, "moves", heading(tuesday)), heading(friday));

    expect(goesToDay(over(bread), friday)).toBe(true);
    expect(goesToDay(over(bread), thursday)).toBe(false);
    expect(goesToDay(over(visit), friday)).toBe(false);
  });

  it("leaves what it is paler where it was, and not at all while its end moves", () => {
    const { place } = swimming;

    expect(lookOfHeld(takenAt(swimming, "moves", hours(tuesday, 1020)).held)).toEqual({
      place,
      look: "pale",
    });
    expect(lookOfHeld(takenAt(swimming, "ends", hours(tuesday, 1020)).held)).toEqual({
      place,
      look: "gone",
    });
    expect(lookOfHeld(takenAt(visit, "moves", heading(tuesday)).held)).toBeNull();
    expect(lookOfHeld(null)).toBeNull();
  });
});

describe("a row of a list held over the days", () => {
  it("goes to the half hours", () => {
    const place = placeForRow(hours(friday, 617));

    expect(place).toEqual(hours(friday, 630));
    expect(isSamePlace(place, placeForRow(hours(friday, 640)))).toBe(true);
    expect(isSamePlace(place, placeForRow(hours(friday, 700)))).toBe(false);
    expect(isSamePlace(place, heading(friday))).toBe(false);
    expect(placeForRow(heading(friday))).toEqual(heading(friday));
  });

  it("starts there, however far into the day it was", () => {
    expect(whenHeldOn(rowOver(swimming, hours(friday, 600)), timeZone)).toMatchObject({
      starts: `${friday}T10:00`,
      ends: `${friday}T11:30`,
    });
    expect(whenHeldOn(rowOver(visit, heading(friday)), timeZone)).toMatchObject({
      starts: friday,
      ends: "2026-12-27",
    });
  });
});
