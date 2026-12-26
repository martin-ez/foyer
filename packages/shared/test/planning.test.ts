import { create } from "@bufbuild/protobuf";
import {
  addAt,
  addOver,
  addTaskOn,
  type ChangeValue,
  type DocumentRow,
  isPosition,
  moveAll,
  moveDate,
  moveToSpace,
  putOn,
  putOnPage,
  type WhenValue,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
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
    });

    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: {
          itemId: id,
          parentId: "inbox",
          position: "",
          task: false,
          when: at("2026-12-24T23:30", "2026-12-25T00:30", ""),
        },
      },
    ]);
  });

  it("makes something that lasts several days, which isn't a task or a line either", () => {
    const { id, changes } = addOver("inbox", "2026-12-24", "2026-12-27");

    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: {
          itemId: id,
          parentId: "inbox",
          position: "",
          task: false,
          when: days("2026-12-24", "2026-12-27"),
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
      at("2026-12-22T10:00", "2026-12-22T11:00", ""),
    );
    expect(putOn(dinner, { day: "2026-12-23", at: null, timeZone })).toEqual(days("2026-12-23"));
  });

  it("leaves a time as written, wherever someone moves it", () => {
    const film = at("2026-12-22T19:00", "2026-12-22T21:00", "");

    expect(putOn(film, { day: "2026-12-24", timeZone })).toEqual(
      at("2026-12-24T19:00", "2026-12-24T21:00", ""),
    );
    expect(putOn(film, { day: "2026-12-24", at: 600, timeZone: "Asia/Tokyo" })).toEqual(
      at("2026-12-24T10:00", "2026-12-24T12:00", ""),
    );
  });

  it("goes by the days and times the calendar shows, and keeps the time zone it's fixed in", () => {
    const newYork = "America/New_York";
    const call = at("2026-12-22T20:00", "2026-12-22T21:00", newYork);

    expect(putOn(call, { day: "2026-12-24", timeZone })).toEqual(
      at("2026-12-23T20:00", "2026-12-23T21:00", newYork),
    );
    expect(putOn(call, { day: "2026-12-24", at: 18 * 60, timeZone })).toEqual(
      at("2026-12-24T12:00", "2026-12-24T13:00", newYork),
    );
    expect(putOn(call, { day: "2026-12-24", at: null, timeZone })).toEqual(days("2026-12-24"));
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

describe("moving a date", () => {
  const usual = at("2026-12-01T18:00", "2026-12-01T19:00");
  const swimming = create(ItemSchema, {
    id: "a",
    when: usual,
    repeat: "FREQ=WEEKLY;BYDAY=TU",
    repeatFrom: RepeatFrom.SCHEDULE,
  });
  const occurrence = "2026-12-22";
  const date = { occurrence, when: at("2026-12-22T18:00", "2026-12-22T19:00") };
  const later = at("2026-12-24T10:00", "2026-12-24T11:00");

  it("moves something that doesn't repeat", () => {
    const item = itemOf({ position: "", when: usual });

    expect(moveDate(item, { occurrence: "", when: usual }, later)).toMatchObject([
      { case: "itemSetWhen", value: { itemId: "a", when: later } },
    ]);
  });

  it("moves one date of something that repeats, or all of them", () => {
    expect(moveDate(swimming, date, later)).toMatchObject([
      { case: "occurrenceSet", value: { itemId: "a", occurrence, when: later } },
    ]);
    expect(moveAll(swimming, [], occurrence, later)).toMatchObject([
      { case: "itemSetWhen" },
      { case: "itemSetRepeat", value: { repeat: "FREQ=WEEKLY;BYDAY=TH" } },
    ]);
  });

  it("gives all the dates their first time, on the days they moved to", () => {
    const { id, repeat, repeatFrom } = swimming;
    const bins = create(ItemSchema, { id, repeat, repeatFrom, when: days("2026-12-01") });
    const other = { occurrence: "2026-12-29", when: days("2026-12-30"), skipped: false };
    const timed = at("2026-12-22T20:00", "2026-12-22T20:20");

    const changes = moveDate(bins, { occurrence, when: days(occurrence) }, timed, [other]);

    expect(changes).toMatchObject([
      {
        case: "occurrenceSet",
        value: { occurrence: "2026-12-29", when: at("2026-12-30T20:00", "2026-12-30T20:20") },
      },
      { case: "itemSetWhen", value: { when: at("2026-12-01T20:00", "2026-12-01T20:20") } },
    ]);
  });
});

describe("moving a bill's date", () => {
  const twiceAMonth = "FREQ=MONTHLY;BYMONTHDAY=1,15";
  const lastDays = "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1";
  const bill = (due: string, repeat = "FREQ=MONTHLY") =>
    create(ItemSchema, {
      ...{ id: "rent", when: days(due), repeat, repeatFrom: RepeatFrom.SCHEDULE, task: true },
      budget: { kind: BudgetKind.EXPENSE },
    });
  const move = (item: Item, from: string, when: WhenValue) => {
    let { when: { starts = "" } = {}, repeat } = item;
    for (const change of moveDate(item, { occurrence: from, when: days(from) }, when)) {
      if (change.case === "itemSetWhen") starts = change.value.when?.starts ?? "";
      else if (change.case === "itemSetRepeat") ({ repeat } = change.value);
      else throw new Error(`A bill can't take ${change.case}.`);
    }
    return [starts, repeat];
  };

  it("makes it due then from then on, not once", () => {
    const rent = bill("2027-01-01");

    expect(move(rent, "2027-01-01", days("2027-01-04"))).toEqual(["2027-01-04", "FREQ=MONTHLY"]);
    expect(move(rent, "2027-01-01", days("2027-01-31"))).toEqual(["2027-01-31", lastDays]);
  });

  it("takes only the day of when it moves to", () => {
    const when = at("2027-01-04T10:00", "2027-01-04T11:00");

    expect(move(bill("2027-01-01"), "2027-01-01", when)).toEqual(["2027-01-04", "FREQ=MONTHLY"]);
  });

  it.each([
    ["FREQ=WEEKLY", "2027-01-04", "2027-01-18", "2027-01-20", "2027-01-06", "FREQ=WEEKLY"],
    [
      ...(["FREQ=WEEKLY;INTERVAL=2", "2027-01-04", "2027-01-18"] as const),
      ...(["2027-01-15", "2027-01-01", "FREQ=WEEKLY;INTERVAL=2"] as const),
    ],
    ["FREQ=MONTHLY", "2027-01-01", "2027-03-01", "2027-03-03", "2027-01-03", "FREQ=MONTHLY"],
    ["FREQ=MONTHLY", "2027-01-01", "2027-02-01", "2027-01-28", "2026-12-28", "FREQ=MONTHLY"],
    ["FREQ=MONTHLY", "2027-02-01", "2027-03-01", "2027-03-31", "2027-02-28", lastDays],
    [
      ...(["FREQ=MONTHLY;INTERVAL=2", "2027-01-05", "2027-03-05"] as const),
      ...(["2027-03-08", "2027-01-08", "FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=8"] as const),
    ],
    [twiceAMonth, "2027-01-15", "2027-02-01", "2027-02-15", "2027-02-01", twiceAMonth],
    ["FREQ=YEARLY", "2027-03-14", "2028-03-14", "2028-04-02", "2027-04-02", "FREQ=YEARLY"],
  ])(
    "by %s, due %s, moves the ones before %s with it to %s",
    (repeat, due, from, to, now, rule) => {
      expect(move(bill(due, repeat), from, days(to))).toEqual([now, rule]);
    },
  );

  it("leaves one that was paid where it is", () => {
    const paid = { occurrence: "2026-12-01", when: days("2026-12-01") };

    expect(moveDate(bill("2027-01-01"), paid, days("2026-12-03"))).toEqual([]);
  });
});
