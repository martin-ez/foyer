import { create } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  changeRepeat,
  changeTick,
  changeWhen,
  type DocumentRow,
  endingOn,
  isId,
  lasting,
  lengthOf,
  overAt,
  parseRepeat,
  skipDate,
  startingAt,
  startingOn,
  timesAllDates,
  type WhenValue,
  whenProblem,
  withoutTime,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { type Item, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const today = "2026-12-22";
const at = (starts: string, ends = "", timeZone = ""): WhenValue => ({ starts, ends, timeZone });

const itemRow = (values: Partial<Item>): DocumentRow => {
  const item = create(ItemSchema, { id: "a", title: "Bins", position: "A", ...values } as Item);
  return { is: "item", id: "a", position: "A", item };
};
const textRow = (text: string): DocumentRow => {
  const line = create(LineSchema, { id: "a", position: "A", kind: LineKind.TEXT, text });
  return { is: "line", id: "a", position: "A", line };
};
const weekly = (values: Partial<Item> = {}) =>
  itemRow({
    when: create(ItemSchema, { when: at("2026-12-01") }).when as NonNullable<Item["when"]>,
    repeat: "FREQ=WEEKLY;BYDAY=TU",
    repeatFrom: RepeatFrom.SCHEDULE,
    ...values,
  });

const plain = (changes: ChangeValue[]) =>
  changes.map(({ case: kind, value }) => {
    const { $typeName: _, ...rest } = value as { $typeName?: string; when?: object };
    if (!rest.when) return [kind, rest];
    const { $typeName: __, ...when } = rest.when as { $typeName?: string };
    return [kind, { ...rest, when }];
  });

describe("whether a time for one date goes to all of them", () => {
  const goesToAll = (values: Partial<Item>, when = at(`${today}T20:00`)) => {
    const row = weekly(values);
    return row.is === "item" && timesAllDates(row.item, when);
  };
  const timed = create(ItemSchema, { when: at("2026-12-01T18:00") }).when as NonNullable<
    Item["when"]
  >;

  it("does when it repeats and has none", () => {
    expect(goesToAll({})).toBe(true);
  });

  it("doesn't when there's no time to give, or they have one", () => {
    expect(goesToAll({}, at("2026-12-23"))).toBe(false);
    expect(goesToAll({ when: timed })).toBe(false);
  });

  it("doesn't when it has no other dates of its own to give it to", () => {
    expect(goesToAll({ repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED })).toBe(false);
    expect(goesToAll({ task: true, repeatFrom: RepeatFrom.TICK })).toBe(false);
  });
});

describe("when something is over", () => {
  it.each([
    ["when it ends", at("2026-12-22T17:00", "2026-12-22T18:30"), "2026-12-22T18:30"],
    ["past midnight", at("2026-12-22T23:00", "2026-12-23T01:00"), "2026-12-23T01:00"],
    ["an hour after it starts without an end", at("2026-12-22T23:30"), "2026-12-23T00:30"],
    ["as its day is, without a time", at("2026-12-31"), "2027-01-01T00:00"],
    ["as its last day is, of several", at("2026-12-22", "2026-12-24"), "2026-12-25T00:00"],
    [
      "as its last day is, though it starts at a time",
      at("2026-12-22T17:00", "2026-12-24"),
      "2026-12-25T00:00",
    ],
  ])("is %s", (_, when, over) => {
    expect(overAt(when)).toBe(over);
  });
});

describe("changing when a row is", () => {
  it("makes a line of text an item on that day, and does nothing to one without", () => {
    expect(changeWhen(textRow("Trip. Book the train"), at(today), null)).toMatchObject([
      { case: "lineTurnIntoItem", value: { lineId: "a", title: "Trip.", task: false } },
      { case: "lineCreate", value: { parentId: "a", text: "Book the train" } },
      { case: "itemSetWhen", value: { itemId: "a", when: { starts: today } } },
    ]);
    expect(changeWhen(textRow("Trip"), null, null)).toEqual([]);
  });

  it("sets or clears an item's date", () => {
    const dated = weekly({ repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED });
    expect(plain(changeWhen(dated, at(today), null))).toEqual([
      ["itemSetWhen", { itemId: "a", when: at(today) }],
    ]);
    expect(plain(changeWhen(dated, null, null))).toEqual([["itemSetWhen", { itemId: "a" }]]);
    expect(changeWhen(itemRow({}), null, null)).toEqual([]);
  });

  const current = { occurrence: today, when: at(today) };

  it("moves only the date something that repeats is on, or puts it back", () => {
    expect(plain(changeWhen(weekly(), at("2026-12-23"), current))).toEqual([
      ["occurrenceSet", { itemId: "a", occurrence: today, when: at("2026-12-23"), skipped: false }],
    ]);
    const moved = { occurrence: today, when: at("2026-12-23") };
    expect(plain(changeWhen(weekly(), at(today), moved))).toEqual([
      ["occurrenceSet", { itemId: "a", occurrence: today, skipped: false }],
    ]);
  });

  const evening = (day: string) => at(`${day}T20:00`, `${day}T20:20`);
  const toAll = ["itemSetWhen", { itemId: "a", when: evening("2026-12-01") }];
  const ofDate = (occurrence: string, when?: WhenValue) => [
    "occurrenceSet",
    { itemId: "a", occurrence, skipped: false, ...(when ? { when } : {}) },
  ];

  it("gives all its dates a time when one gets its first", () => {
    expect(plain(changeWhen(weekly(), evening(today), current))).toEqual([toAll]);
  });

  it("gives them all the time when the one that gets it goes to another day, alone", () => {
    const wednesday = evening("2026-12-23");
    expect(plain(changeWhen(weekly(), wednesday, current))).toEqual([
      ofDate(today, wednesday),
      toAll,
    ]);
    const moved = { occurrence: today, when: at("2026-12-23") };
    expect(plain(changeWhen(weekly(), wednesday, moved))).toEqual([
      ofDate(today, wednesday),
      toAll,
    ]);
    expect(plain(changeWhen(weekly(), evening(today), moved))).toEqual([ofDate(today), toAll]);
  });

  it("gives the time to dates on another day too, but not to one with a time of its own", () => {
    const changed = [
      { occurrence: "2026-12-29", when: at("2026-12-30"), skipped: false },
      { occurrence: "2027-01-05", when: at("2027-01-05T09:00"), skipped: false },
      { occurrence: "2027-01-12", skipped: true },
    ];
    expect(plain(changeWhen(weekly(), evening(today), current, changed))).toEqual([
      ofDate("2026-12-29", evening("2026-12-30")),
      toAll,
    ]);
  });

  it("changes the time of only one date once they have one", () => {
    const timed = weekly({ when: evening("2026-12-01") as NonNullable<Item["when"]> });
    const [was, later] = [evening(today), at(`${today}T21:00`, `${today}T21:20`)];
    expect(plain(changeWhen(timed, later, { occurrence: today, when: was }))).toEqual([
      ofDate(today, later),
    ]);
  });

  it("moves the only date there is of a task that repeats from its tick", () => {
    const watering = weekly({ task: true, repeatFrom: RepeatFrom.TICK });
    expect(changeWhen(watering, at("2026-12-23"), current)).toMatchObject([
      { case: "itemSetWhen" },
    ]);
  });

  it("stops repeating without a date", () => {
    expect(changeWhen(weekly(), null, current)).toMatchObject([
      { case: "itemSetRepeat", value: { repeat: "" } },
      { case: "itemSetWhen", value: { itemId: "a" } },
    ]);
  });
});

describe("skipping one date", () => {
  it("leaves the others, and takes away the tick a task has for it", () => {
    const skips = ["occurrenceSet", { itemId: "a", occurrence: today, skipped: true }];
    expect(plain(skipDate({ id: "a" }, today, {}, today))).toEqual([skips]);
    expect(plain(skipDate({ id: "a" }, today, { ticked: ["2026-12-15"] }, today))).toEqual([skips]);
    expect(plain(skipDate({ id: "a" }, today, { ticked: ["2026-12-15", today] }, today))).toEqual([
      ["itemUntick", { itemId: "a", occurrence: today }],
      skips,
    ]);
  });

  it("leaves a habit ticked for the day it was done", () => {
    const habit = create(ItemSchema, { id: "a", habit: { colour: "sage" } });
    expect(plain(skipDate(habit, today, { ticked: [today] }, today))).toEqual([
      ["occurrenceSet", { itemId: "a", occurrence: today, skipped: true }],
    ]);
  });
});

describe("changing when a bill of the Budget is", () => {
  const bill = weekly({
    when: create(ItemSchema, { when: at("2026-12-15") }).when as NonNullable<Item["when"]>,
    repeat: "FREQ=MONTHLY",
    budget: create(ItemSchema, { budget: { kind: BudgetKind.EXPENSE } }).budget as NonNullable<
      Item["budget"]
    >,
  });

  it("moves its due date from then on", () => {
    const current = { occurrence: "2026-12-15", when: at("2026-12-15") };
    expect(plain(changeWhen(bill, at("2026-12-20"), current))).toEqual([
      ["itemSetWhen", { itemId: "a", when: at("2026-12-20") }],
    ]);
    expect(plain(changeWhen(bill, at("2026-12-31"), current))).toEqual([
      ["itemSetWhen", { itemId: "a", when: at("2026-12-31") }],
      [
        "itemSetRepeat",
        {
          itemId: "a",
          repeat: "FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1",
          repeatFrom: RepeatFrom.SCHEDULE,
        },
      ],
    ]);
  });

  it("never takes the date away", () => {
    expect(changeWhen(bill, null, null)).toEqual([]);
  });
});

describe("changing how a row repeats", () => {
  const { SCHEDULE, TICK, UNSPECIFIED } = RepeatFrom;
  const by = (repeat: string, fromTick = false) => {
    const rule = parseRepeat(repeat);
    if (!rule) throw new Error(`Foyer can't read ${repeat}`);
    return { rule, fromTick };
  };

  it("counts from its date, or from today without one", () => {
    const dated = weekly({ repeat: "", repeatFrom: UNSPECIFIED });
    const current = { occurrence: "", when: at("2026-12-01") };
    expect(plain(changeRepeat(dated, by("FREQ=MONTHLY;BYMONTHDAY=1"), current, today))).toEqual([
      ["itemSetRepeat", { itemId: "a", repeat: "FREQ=MONTHLY;BYMONTHDAY=1", repeatFrom: SCHEDULE }],
    ]);
    expect(changeRepeat(textRow("Bins"), by("FREQ=WEEKLY;BYDAY=TU"), null, today)).toMatchObject([
      { case: "lineTurnIntoItem" },
      { case: "itemSetWhen", value: { when: { starts: today } } },
      { case: "itemSetRepeat", value: { repeat: "FREQ=WEEKLY;BYDAY=TU" } },
    ]);
  });

  it("goes on from the date it's on now, and stops there", () => {
    const current = { occurrence: today, when: at("2026-12-23") };
    const yearly = by("FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=23");
    expect(changeRepeat(weekly(), yearly, current, today)).toMatchObject([
      { case: "itemSetWhen", value: { when: { starts: "2026-12-23" } } },
      { case: "itemSetRepeat", value: { repeat: "FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=23" } },
    ]);
    expect(changeRepeat(weekly(), null, current, today)).toMatchObject([
      { case: "itemSetRepeat", value: { repeat: "", repeatFrom: UNSPECIFIED } },
      { case: "itemSetWhen", value: { when: { starts: "2026-12-23" } } },
    ]);
    expect(changeRepeat(itemRow({}), null, null, today)).toEqual([]);
  });

  it("counts a task from the day it's ticked when asked, and from its dates again", () => {
    const watering = weekly({ task: true });
    const current = { occurrence: "2026-12-01", when: at("2026-12-01") };
    expect(changeRepeat(watering, by("FREQ=DAILY;INTERVAL=3", true), current, today)).toMatchObject(
      [{ case: "itemSetRepeat", value: { repeat: "FREQ=DAILY;INTERVAL=3", repeatFrom: TICK } }],
    );
    const ticked = weekly({ task: true, repeat: "FREQ=WEEKLY", repeatFrom: TICK });
    expect(changeRepeat(ticked, by("FREQ=WEEKLY;BYDAY=TU"), current, today)).toMatchObject([
      { case: "itemSetRepeat", value: { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: SCHEDULE } },
    ]);
  });

  it("changes nothing when it repeats like that already", () => {
    const current = { occurrence: "2026-12-01", when: at("2026-12-01") };
    expect(changeRepeat(weekly(), by("FREQ=WEEKLY;BYDAY=TU"), current, today)).toEqual([]);
  });
});

describe("ticking", () => {
  it("adds a tick of its own, and takes one away by its day", () => {
    const ticked = changeTick("a", today, true, today);
    expect(ticked).toMatchObject({
      case: "itemTick",
      value: { itemId: "a", occurrence: today, today },
    });
    expect(ticked.case === "itemTick" && isId(ticked.value.tickId)).toBe(true);
    expect(changeTick("a", today, false, today)).toMatchObject({
      case: "itemUntick",
      value: { itemId: "a", occurrence: today },
    });
  });
});

describe("a date being picked", () => {
  const dinner = at("2026-12-24T19:00", "2026-12-24T21:30");
  const trip = at("2026-12-24", "2026-12-27");

  it("moves its last day and its times along with its first", () => {
    expect(startingOn(null, today)).toEqual(at(today));
    expect(startingOn(trip, "2026-12-30")).toEqual(at("2026-12-30", "2027-01-02"));
    expect(startingOn(dinner, today)).toEqual(at(`${today}T19:00`, `${today}T21:30`));
  });

  it("keeps how long it lasts at another time, an hour to start with", () => {
    expect(startingAt(at(today), "17:00")).toEqual(at(`${today}T17:00`, `${today}T18:00`));
    expect(startingAt(dinner, "20:00")).toEqual(at("2026-12-24T20:00", "2026-12-24T22:30"));
    expect(startingAt(dinner, "23:00").ends).toBe("2026-12-25T01:30");
    expect(startingAt(trip, "09:00")).toEqual(at("2026-12-24T09:00", "2026-12-27T10:00"));
  });

  it("lasts as long as it's told, past midnight too", () => {
    expect(lengthOf(lasting(dinner, 25))).toBe(25);
    expect(lasting(dinner, 360).ends).toBe("2026-12-25T01:00");
    expect(lengthOf(at("2026-12-24T19:00"))).toBeNull();
    expect(lengthOf(trip)).toBeNull();
  });

  it("goes back to days alone", () => {
    expect(withoutTime(dinner)).toEqual(at("2026-12-24"));
    expect(withoutTime(at("2026-12-24T09:00", "2026-12-27T10:00", "Europe/Madrid"))).toEqual(trip);
  });

  it("takes another last day, moving the first when it's later", () => {
    expect(endingOn(at(today), "2026-12-25")).toEqual(at(today, "2026-12-25"));
    expect(endingOn(trip, null)).toEqual(at("2026-12-24"));
    expect(endingOn(trip, today)).toEqual(at(today));
    expect(endingOn(dinner, "2026-12-26").ends).toBe("2026-12-26T21:30");
    expect(endingOn(endingOn(dinner, "2026-12-26"), null)).toEqual(dinner);
    expect(endingOn(dinner, today)).toEqual(at(`${today}T19:00`, `${today}T21:30`));
  });

  it("is always a date the household takes", () => {
    for (const when of [at(today), trip, dinner]) {
      for (const day of [null, "2026-12-20", "2027-01-04"]) {
        const ending = endingOn(when, day);
        for (const picked of [ending, startingAt(ending, "23:55"), withoutTime(ending)]) {
          expect(whenProblem(picked), JSON.stringify(picked)).toBeNull();
        }
      }
    }
  });
});
