import { create } from "@bufbuild/protobuf";
import { CalendarState, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { describe, expect, it } from "vitest";
import {
  addedSeveralTo,
  addedTo,
  captureSpace,
  captureSpaces,
  chipDay,
  datedFor,
  eventWhenChip,
  neverRepeats,
  spaceName,
  startingWhen,
  taskWhenChip,
  whenProblem,
} from "../src/capture/capture-start";

const inbox = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a0",
  kind: SpaceKind.INBOX,
  calendarState: CalendarState.NONE,
});
const home = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a1",
  kind: SpaceKind.SHARED,
  name: "Home",
  calendarState: CalendarState.SYNCING,
});
const garden = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a2",
  kind: SpaceKind.PERSONAL,
  name: "Garden",
  calendarState: CalendarState.NONE,
});
const work = create(SpaceSchema, {
  id: "019a8f4e-5c00-7000-8000-0000000000a3",
  kind: SpaceKind.PERSONAL,
  name: "Work",
  calendarState: CalendarState.SYNCING,
});
const spaces = [garden, home, inbox, work];
const today = "2026-12-08";

describe("captureSpace", () => {
  it("goes in the space the view starts it in, else the Inbox", () => {
    expect(captureSpace("task", { spaceId: garden.id }, spaces, undefined)).toBe(garden);
    expect(captureSpace("task", { date: today }, spaces, undefined)).toBe(inbox);
    expect(captureSpace("note", {}, spaces, undefined)).toBe(inbox);
  });

  it("goes in the space picked since it opened, over the view's", () => {
    expect(captureSpace("task", { spaceId: garden.id }, spaces, home.id)).toBe(home);
    expect(captureSpace("task", { spaceId: garden.id }, spaces, inbox.id)).toBe(inbox);
  });

  it("goes in the Inbox from a space the member no longer has, such as an archived one", () => {
    const archived = create(SpaceSchema, { ...garden, archived: true });

    expect(captureSpace("task", { spaceId: garden.id }, [inbox, archived], undefined)).toBe(inbox);
    expect(
      captureSpace("task", { spaceId: "019a8f4e-5c00-7000-8000-0000000000a9" }, spaces, undefined),
    ).toBe(inbox);
  });

  it("puts an event only in a space with a Google calendar: picked, the view's, the last one, or the first", () => {
    expect(captureSpace("event", { spaceId: home.id }, spaces, work.id, null)).toBe(work);
    expect(captureSpace("event", { spaceId: work.id }, spaces, garden.id, home.id)).toBe(work);
    expect(captureSpace("event", { spaceId: garden.id }, spaces, undefined, work.id)).toBe(work);
    expect(captureSpace("event", {}, spaces, inbox.id, null)).toBe(home);
  });

  it("has nowhere for an event while no space has a Google calendar", () => {
    expect(captureSpace("event", {}, [inbox, garden], undefined, null)).toBeNull();
  });
});

describe("captureSpaces", () => {
  it("offers every space in the order of their cards, and for an event those with a Google calendar", () => {
    expect(captureSpaces("task", spaces)).toEqual([inbox, home, garden, work]);
    expect(captureSpaces("event", spaces)).toEqual([home, work]);
  });

  it("leaves out archived spaces", () => {
    const archived = create(SpaceSchema, { ...work, archived: true });

    expect(captureSpaces("task", [garden, home, inbox, archived])).toEqual([inbox, home, garden]);
    expect(captureSpaces("event", [garden, home, inbox, archived])).toEqual([home]);
  });
});

describe("spaceName", () => {
  it("names the Inbox, and any other space by its own name", () => {
    expect(spaceName(inbox)).toBe("Inbox");
    expect(spaceName(home)).toBe("Home");
  });
});

describe("when a captured task is", () => {
  it("starts on the day the view says, with no time and no repeat", () => {
    expect(startingWhen({ date: today })).toEqual({ date: today, time: "", repeat: neverRepeats });
    expect(startingWhen({})).toEqual({ date: "", time: "", repeat: neverRepeats });
  });

  it("refuses a day that isn't a date, a time that isn't hours and minutes, and a time without a day", () => {
    expect(whenProblem({ date: "", time: "" })).toBeNull();
    expect(whenProblem({ date: today, time: "19:00" })).toBeNull();
    expect(whenProblem({ date: "Tuesday", time: "" })).toBe("A date is a day, as in 2026-11-17.");
    expect(whenProblem({ date: today, time: "7pm" })).toBe(
      "A time is hours and minutes, as in 19:00.",
    );
    expect(whenProblem({ date: "", time: "19:00" })).toBe("A time needs a day.");
  });

  it("gives the day and its time in minutes to add it with, or nothing undated", () => {
    expect(datedFor({ date: today, time: "19:00" })).toEqual({ date: today, time: 19 * 60 });
    expect(datedFor({ date: today, time: "" })).toEqual({ date: today, time: null });
    expect(datedFor({ date: "", time: "" })).toBeNull();
    expect(datedFor({ date: "Tuesday", time: "" })).toBeNull();
  });
});

describe("chipDay", () => {
  it("names a day of this month by its weekday and number, and another month's with its month", () => {
    expect(chipDay("2026-12-15", today, "en-GB")).toBe("Tue 15");
    expect(chipDay(today, today, "en-GB")).toBe("Tue 8");
    expect(chipDay("2027-01-04", today, "en-GB")).toBe("Mon 4 Jan");
  });

  it("puts the weekday first where the locale would put the number first", () => {
    expect(chipDay("2026-12-15", today, "en-US")).toBe("Tue 15");
  });
});

describe("taskWhenChip", () => {
  it("says the day and its time, or nothing before there's a day", () => {
    expect(taskWhenChip({ date: "2026-12-15", time: "19:00" }, today, "en-GB")).toBe(
      "Tue 15 · 19:00",
    );
    expect(taskWhenChip({ date: "2026-12-15", time: "" }, today, "en-GB")).toBe("Tue 15");
    expect(taskWhenChip({ date: "", time: "" }, today, "en-GB")).toBeNull();
  });
});

describe("eventWhenChip", () => {
  const evening = {
    allDay: false,
    startsOn: "2026-12-12",
    endsOn: "2026-12-12",
    startTime: "19:00",
    endTime: "20:00",
  };

  it("says its day, from when to when", () => {
    expect(eventWhenChip(evening, today, "en-GB")).toBe("Sat 12 · 19:00–20:00");
  });

  it("says both days of one that ends on another", () => {
    expect(
      eventWhenChip(
        { ...evening, endsOn: "2026-12-13", startTime: "23:00", endTime: "01:00" },
        today,
        "en-GB",
      ),
    ).toBe("Sat 12 · 23:00 – Sun 13 · 1:00");
  });

  it("says only its days when it's all day", () => {
    expect(eventWhenChip({ ...evening, allDay: true }, today, "en-GB")).toBe("Sat 12");
    expect(eventWhenChip({ ...evening, allDay: true, endsOn: "2026-12-14" }, today, "en-GB")).toBe(
      "Sat 12 – Mon 14",
    );
  });

  it("says nothing while its fields don't describe a time", () => {
    expect(eventWhenChip({ ...evening, startTime: "7pm" }, today, "en-GB")).toBeNull();
    expect(eventWhenChip({ ...evening, startsOn: "Saturday" }, today, "en-GB")).toBeNull();
  });
});

describe("addedTo", () => {
  it("says where what was added is, the Inbox by its name", () => {
    expect(addedTo(" Picture hooks ", home)).toBe("“Picture hooks” is in Home");
    expect(addedTo("Bins out", inbox)).toBe("“Bins out” is in Inbox");
  });
});

describe("addedSeveralTo", () => {
  it("says how many tasks were added, and where", () => {
    expect(addedSeveralTo(4, inbox)).toBe("4 tasks are in Inbox");
    expect(addedSeveralTo(2, home)).toBe("2 tasks are in Home");
  });
});
