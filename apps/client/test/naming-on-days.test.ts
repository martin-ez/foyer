import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import { calendarAt } from "../src/household/calendar-at";
import { moveOnCalendar } from "../src/household/moving";
import { Paper } from "../src/writing/paper";
import { PretendDevice } from "./pretend-device";

const [thursday, saturday] = ["2026-12-24", "2026-12-26"];

let device: PretendDevice;
let week: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/calendar").open();
  week = new Paper("calendar", "calendar", { around: "week" });
});
afterEach(async () => {
  device.editor.stop();
  messages.drop();
  calendarAt.set({ day: null, from: null });
  await device.close();
  vi.useRealTimers();
});

const named = () => device.editor.on.get()?.id ?? "";
const whenOf = (id: string) => device.found(id)?.when;
const said = () => messages.shown.get()?.words;
const spoken = () => messages.spoken.get()?.words;
const atHour = (day: string, from: string, until: string) => ({
  starts: `${day}T${from}`,
  ends: `${day}T${until}`,
  timeZone: "Europe/Madrid",
});

describe("something started on the days of the calendar", () => {
  it("is on the day and at the hour someone drew, and named there", () => {
    device.editor.startAt(week, 750, 90, thursday);
    const id = named();
    device.type("Film night");
    device.editor.stop();

    expect(device.found(id)).toMatchObject({
      title: "Film night",
      task: false,
      when: atHour(thursday, "12:30", "14:00"),
    });
    expect(device.editor.isAtHour(id)).toBe(true);
  });

  it("lasts all the days someone drew over", () => {
    device.editor.startOver(week, thursday, saturday);
    const id = named();
    device.type("Trip to Porto");
    device.editor.stop();

    expect(whenOf(id)).toMatchObject({ starts: thursday, ends: saturday });
  });

  it("isn't kept without a name", () => {
    device.editor.startAt(week, 750, 60, thursday);
    const id = named();

    device.editor.stop();

    expect(device.found(id)).toBeUndefined();
  });

  it("stays to be named on another day, and not once it has no time", () => {
    device.editor.startAt(week, 750, 60, thursday);
    device.type("Film");

    device.editor.setWhen(atHour(saturday, "19:00", "20:00"));
    expect(named()).not.toBe("");

    device.editor.setWhen({ starts: saturday, ends: "", timeZone: "" });
    expect(named()).toBe("");
  });
});

describe("adding from the calendar", () => {
  it("opens the list of the day it's open at, to add there", () => {
    calendarAt.set({ day: thursday, from: null });

    device.editor.addTo("calendar");
    expect(device.places.place.get().trail.at(-1)?.id).toBe(thursday);
    device.editor.shown(new Paper(thursday, thursday, { day: thursday }));
    device.type("Buy ice");
    const id = named();
    device.editor.stop();

    expect(device.found(id)).toMatchObject({ title: "Buy ice", when: { starts: thursday } });
  });
});

describe("the last day of something that lasts several", () => {
  it("is only spoken once it changes, and comes back with Undo", () => {
    device.editor.startOver(week, thursday, saturday);
    const id = named();
    device.type("Trip");
    device.editor.stop();
    const when = { starts: thursday, ends: saturday, timeZone: "" };

    const longer = { ...when, ends: "2026-12-27" };
    moveOnCalendar(device.household, device.editor, { id, occurrence: "", when }, longer, {
      isInSight: () => true,
      ends: true,
    });

    expect(whenOf(id)).toMatchObject({ ends: "2026-12-27" });
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Trip” is now Thu 24 to Sun 27 Dec");
    device.editor.takeBack();
    expect(whenOf(id)).toMatchObject({ ends: saturday });
  });
});
