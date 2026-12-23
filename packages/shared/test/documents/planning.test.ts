import { create } from "@bufbuild/protobuf";
import {
  addAt,
  addTaskOn,
  type ChangeValue,
  type DocumentRow,
  inTimeZone,
  isPosition,
  moveAll,
  moveDate,
  moveDateBack,
  moveToSpace,
  putOn,
  putOnPage,
  type WhenValue,
} from "@foyer/shared/documents";
import { type Item, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const timeZone = "Europe/Madrid";
const at = (starts: string, ends = "", zone = timeZone): WhenValue => ({
  starts,
  ends,
  timeZone: zone,
});
const days = (first: string, last = "") => at(first, last, "");

const itemOf = (values: Partial<Pick<Item, "position" | "task">> & { when?: WhenValue }) =>
  create(ItemSchema, { id: "a", parentId: "inbox", ...values });
const row = (id: string, position: string): DocumentRow => ({
  is: "item",
  id,
  position,
  item: create(ItemSchema, { id, position }),
});
const positionIn = (changes: ChangeValue[]) => {
  const last = changes.at(-1);
  return last?.case === "move" || last?.case === "itemCreate" ? last.value.position : null;
};

describe("adding something to a day", () => {
  it("makes a task for that day, after the last line of the space", () => {
    const { id, changes } = addTaskOn({ id: "inbox", rows: [row("b", "m")] }, "2026-12-24");

    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: { itemId: id, parentId: "inbox", task: true, when: { starts: "2026-12-24" } },
      },
    ]);
    const position = positionIn(changes) ?? "";
    expect(isPosition(position) && position > "m").toBe(true);
  });

  it("makes something at an hour that isn't a task or a line", () => {
    const { id, changes } = addAt("inbox", {
      day: "2026-12-24",
      at: 23.5 * 60,
      minutes: 60,
      timeZone,
    });

    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: {
          itemId: id,
          parentId: "inbox",
          position: "",
          task: false,
          when: at("2026-12-24T23:30", "2026-12-25T00:30"),
        },
      },
    ]);
  });
});

describe("putting something on a day of the calendar", () => {
  const dinner = at("2026-12-22T19:00", "2026-12-22T20:30");

  it("keeps its time and how long it lasts, or gives it another", () => {
    expect(putOn(dinner, { day: "2026-12-24", timeZone })).toEqual(
      at("2026-12-24T19:00", "2026-12-24T20:30"),
    );
    expect(putOn(dinner, { day: "2026-12-24", at: 615, timeZone })).toEqual(
      at("2026-12-24T10:15", "2026-12-24T11:45"),
    );
  });

  it("gives an hour to what had none, and takes a time away", () => {
    expect(putOn(days("2026-12-22"), { day: "2026-12-22", at: 600, timeZone })).toEqual(
      at("2026-12-22T10:00", "2026-12-22T11:00"),
    );
    expect(putOn(dinner, { day: "2026-12-23", at: null, timeZone })).toEqual(days("2026-12-23"));
  });

  it("goes by the days and times the calendar shows, not those of another time zone", () => {
    const call = at("2026-12-22T20:00", "2026-12-22T21:00", "America/New_York");

    expect(inTimeZone(call, timeZone)).toEqual(at("2026-12-23T02:00", "2026-12-23T03:00"));
    expect(inTimeZone(days("2026-12-22"), timeZone)).toEqual(days("2026-12-22"));
    expect(putOn(call, { day: "2026-12-24", timeZone })).toEqual(
      at("2026-12-24T02:00", "2026-12-24T03:00"),
    );
  });
});

describe("moving something to a space", () => {
  const space = { id: "home", rows: [row("b", "m")] };
  const when = days("2026-12-24");

  it("keeps what was made on the calendar off the lines of its page", () => {
    const changes = moveToSpace(itemOf({ position: "", when }), space);

    expect(changes).toMatchObject([
      { case: "move", value: { id: "a", parentId: "home", position: "" } },
    ]);
  });

  it("puts a task, and what was a line already, at the end of its page", () => {
    for (const item of [
      itemOf({ position: "", task: true, when }),
      itemOf({ position: "c", when }),
    ]) {
      expect((positionIn(moveToSpace(item, space)) ?? "") > "m").toBe(true);
    }
  });
});

describe("a line on a page for something made on the calendar", () => {
  const page = { id: "inbox", rows: [row("b", "m")] };
  const when = days("2026-12-24");

  it("is its last one, and only when it had none", () => {
    expect((positionIn(putOnPage(itemOf({ position: "", when }), page)) ?? "") > "m").toBe(true);
    expect(putOnPage(itemOf({ position: "c", when }), page)).toEqual([]);
  });
});

describe("moving a date and putting it back", () => {
  const usual = at("2026-12-01T18:00", "2026-12-01T19:00");
  const repeat = "FREQ=WEEKLY;BYDAY=TU";
  const swimming = create(ItemSchema, {
    id: "a",
    when: usual,
    repeat,
    repeatFrom: RepeatFrom.SCHEDULE,
  });
  const occurrence = "2026-12-22";
  const date = { occurrence, when: at("2026-12-22T18:00", "2026-12-22T19:00") };
  const later = at("2026-12-24T10:00", "2026-12-24T11:00");

  it("moves something that doesn't repeat, and gives it back when it was", () => {
    const item = itemOf({ position: "", when: usual });

    expect(moveDate(item, { occurrence: "", when: usual }, later)).toMatchObject([
      { case: "itemSetWhen", value: { itemId: "a", when: later } },
    ]);
    expect(moveDateBack(item, [], "")).toMatchObject([
      { case: "itemSetWhen", value: { itemId: "a", when: usual } },
    ]);
  });

  it("moves one date of something that repeats, and puts it back among the others", () => {
    expect(moveDate(swimming, date, later)).toMatchObject([
      { case: "occurrenceSet", value: { itemId: "a", occurrence, when: later } },
    ]);
    const [back] = moveDateBack(swimming, [], occurrence);
    expect(back).toMatchObject({ case: "occurrenceSet", value: { itemId: "a", occurrence } });
    expect(back?.value).not.toHaveProperty("when");
  });

  it("puts a date that had moved before back to where it had moved", () => {
    const before = at("2026-12-23T18:00", "2026-12-23T19:00");
    const changed = [{ occurrence, when: before, skipped: false }];

    expect(moveDateBack(swimming, changed, occurrence)).toMatchObject([
      { case: "occurrenceSet", value: { occurrence, when: before } },
    ]);
  });

  it("puts all the dates back once they moved with it", () => {
    expect(moveAll(swimming, [], occurrence, later)).toMatchObject([
      { case: "itemSetWhen" },
      { case: "itemSetRepeat", value: { repeat: "FREQ=WEEKLY;BYDAY=TH" } },
    ]);
    expect(moveDateBack(swimming, [], occurrence, true)).toMatchObject([
      { case: "itemSetWhen", value: { itemId: "a", when: usual } },
      { case: "itemSetRepeat", value: { itemId: "a", repeat } },
    ]);
  });
});
