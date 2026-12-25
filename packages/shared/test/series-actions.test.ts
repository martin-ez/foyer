import { create } from "@bufbuild/protobuf";
import {
  type ChangedDate,
  type ChangeValue,
  canRepeat,
  changeLaterOnes,
  documentRows,
  isId,
  makeTask,
  moveAll,
  ownItem,
  type WhenValue,
} from "@foyer/shared";
import { type Item, ItemSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { describe, expect, it } from "vitest";

const { SCHEDULE, TICK } = RepeatFrom;
const home = "home";

const at = (starts: string, ends = "", timeZone = ""): WhenValue => ({ starts, ends, timeZone });

const series = (when: WhenValue, repeat: string, values: Partial<Item> = {}): Item => {
  const { task = false, repeatFrom = SCHEDULE, position = "", title = "Class", icon = "" } = values;
  const of = { id: "class", parentId: home, title, icon, task, position, when, repeat, repeatFrom };
  return create(ItemSchema, of);
};

const moved = (occurrence: string, when: WhenValue): ChangedDate => ({
  occurrence,
  when,
  skipped: false,
});
const skipped = (occurrence: string): ChangedDate => ({ occurrence, skipped: true });

const plain = (changes: ChangeValue[]) =>
  changes.map(({ case: kind, value }) => {
    const { $typeName: _, ...rest } = value as { $typeName?: string; when?: object };
    if (!rest.when) return [kind, rest];
    const { $typeName: __, ...when } = rest.when as { $typeName?: string };
    return [kind, { ...rest, when }];
  });

describe("moving every date of something that repeats", () => {
  const weekly = series(at("2026-12-01T18:00", "2026-12-01T19:00"), "FREQ=WEEKLY;BYDAY=TU");

  it("moves the first by as many days, and the rule, at the new times", () => {
    expect(
      plain(moveAll(weekly, [], "2026-12-15", at("2026-12-17T17:00", "2026-12-17T18:30"))),
    ).toEqual([
      ["itemSetWhen", { itemId: "class", when: at("2026-12-03T17:00", "2026-12-03T18:30") }],
      ["itemSetRepeat", { itemId: "class", repeat: "FREQ=WEEKLY;BYDAY=TH", repeatFrom: SCHEDULE }],
    ]);
  });

  it("keeps the rule when only the time changes", () => {
    expect(plain(moveAll(weekly, [], "2026-12-15", at("2026-12-15T17:00")))).toEqual([
      ["itemSetWhen", { itemId: "class", when: at("2026-12-01T17:00") }],
    ]);
  });

  it("puts that date back among the others if it had moved on its own, and no other", () => {
    const changed = [
      moved("2026-12-15", at("2026-12-16")),
      moved("2026-12-22", at("2026-12-23")),
      skipped("2026-12-08"),
    ];

    const changes = moveAll(weekly, changed, "2026-12-15", at("2026-12-15T17:00"));

    expect(changes.filter(({ case: kind }) => kind === "occurrenceSet")).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      case: "occurrenceSet",
      value: { itemId: "class", occurrence: "2026-12-15" },
    });
  });

  it("just sets the date of a task that repeats from the day it's ticked, or doesn't repeat", () => {
    const plants = series(at("2026-12-01"), "FREQ=WEEKLY;BYDAY=TU", {
      task: true,
      repeatFrom: TICK,
    });
    const once = series(at("2026-12-01"), "");
    const set = [["itemSetWhen", { itemId: "class", when: at("2026-12-03") }]];

    expect(plain(moveAll(plants, [], "2026-12-01", at("2026-12-03")))).toEqual(set);
    expect(plain(moveAll(once, [], "", at("2026-12-03")))).toEqual(set);
  });
});

describe("changing one date of something that repeats and all later ones", () => {
  const when = at("2026-12-01T18:00");

  it("ends it the day before, and starts another with what it's called", () => {
    const weekly = series(when, "FREQ=WEEKLY;BYDAY=TU", { title: "Yoga", icon: "bell" });

    const { id, changes } = changeLaterOnes(weekly, [], "2026-12-15", at("2026-12-16T20:00"), []);

    expect(isId(id)).toBe(true);
    expect(changes).toMatchObject([
      {
        case: "itemSetRepeat",
        value: { itemId: "class", repeat: "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261214" },
      },
      {
        case: "itemCreate",
        value: {
          itemId: id,
          parentId: home,
          position: "",
          title: "Yoga",
          icon: "bell",
          when: at("2026-12-16T20:00"),
          repeat: "FREQ=WEEKLY;BYDAY=WE",
          repeatFrom: SCHEDULE,
        },
      },
    ]);
  });

  it("puts the new one below it when it's in the document's rows", () => {
    const first = series(when, "FREQ=WEEKLY", { position: "B" });
    const after = create(ItemSchema, { id: "z", parentId: home, position: "M" });
    const rows = documentRows(home, [first, after], []);

    const { changes } = changeLaterOnes(first, [], "2026-12-15", when, rows);

    const positions = changes.flatMap((change) =>
      change.case === "itemCreate" ? [change.value.position ?? ""] : [],
    );
    expect(positions).toHaveLength(1);
    expect(positions.every((position) => "B" < position && position < "M")).toBe(true);
  });

  it("shares the dates its rule counts between the two", () => {
    const counted = series(when, "FREQ=WEEKLY;BYDAY=TU;COUNT=5");

    const { changes } = changeLaterOnes(counted, [], "2026-12-15", at("2026-12-15"), []);

    expect(changes).toMatchObject([
      { value: { repeat: "FREQ=WEEKLY;BYDAY=TU;UNTIL=20261214" } },
      { value: { repeat: "FREQ=WEEKLY;BYDAY=TU;COUNT=3" } },
    ]);
  });

  it("takes later moves and skips along, on the days the new one is still on", () => {
    const weekly = series(when, "FREQ=WEEKLY;BYDAY=TU,TH");
    const changed = [
      skipped("2026-12-08"),
      moved("2026-12-15", at("2026-12-16")),
      skipped("2026-12-22"),
      moved("2026-12-24", at("2026-12-26")),
      { occurrence: "2026-12-29", skipped: false },
    ];
    const daysOf = (changes: ChangeValue[]) =>
      changes.flatMap((change) =>
        change.case === "occurrenceSet" ? [[change.value.occurrence, change.value.skipped]] : [],
      );

    const later = changeLaterOnes(weekly, changed, "2026-12-15", at("2026-12-15T20:00"), []);
    const elsewhere = changeLaterOnes(weekly, changed, "2026-12-15", at("2026-12-17"), []);

    expect(daysOf(later.changes)).toEqual([
      ["2026-12-22", true],
      ["2026-12-24", false],
    ]);
    expect(daysOf(elsewhere.changes)).toEqual([["2026-12-24", false]]);
  });

  it("changes all of them from the first date, keeping the item", () => {
    const weekly = series(when, "FREQ=WEEKLY;BYDAY=TU");
    const to = at("2026-12-02T18:00");

    const { id, changes } = changeLaterOnes(weekly, [], "2026-12-01", to, []);

    expect(id).toBe("class");
    expect(plain(changes)).toEqual(plain(moveAll(weekly, [], "2026-12-01", to)));
  });
});

describe("making one date an item of its own", () => {
  const weekly = series(at("2026-12-01T18:00", "2026-12-01T19:00"), "FREQ=WEEKLY", {
    title: "Yoga",
    icon: "bell",
    task: true,
  });

  it("starts from that date, with the title, mark and icon, and no repeat", () => {
    const { id, changes } = ownItem(weekly, [], "2026-12-15", []);

    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: {
          itemId: id,
          parentId: home,
          position: "",
          title: "Yoga",
          task: true,
          icon: "bell",
          when: at("2026-12-15T18:00", "2026-12-15T19:00"),
          repeat: "",
          seriesId: "class",
          occurrence: "2026-12-15",
        },
      },
    ]);
  });

  it("stays where that date had moved to", () => {
    const changed = [moved("2026-12-15", at("2026-12-17T10:00"))];

    expect(ownItem(weekly, changed, "2026-12-15", []).changes).toMatchObject([
      { value: { when: at("2026-12-17T10:00"), occurrence: "2026-12-15" } },
    ]);
  });

  it("can't repeat, though what it's from can", () => {
    const [made] = ownItem(weekly, [], "2026-12-15", []).changes;
    if (made?.case !== "itemCreate") throw new Error("It made no item");

    expect(canRepeat(made.value)).toBe(false);
    expect(canRepeat(weekly)).toBe(true);
  });
});

describe("making something that repeats a task", () => {
  const madrid = "Europe/Madrid";
  const setTask = ["itemSetTask", { itemId: "class", task: true }];

  it("goes on from its current date, with the dates it has left", () => {
    const counted = series(at("2026-12-01T18:00"), "FREQ=WEEKLY;COUNT=5");

    expect(plain(makeTask(counted, [], "2026-12-10", madrid))).toEqual([
      setTask,
      ["itemSetWhen", { itemId: "class", when: at("2026-12-15T18:00") }],
      ["itemSetRepeat", { itemId: "class", repeat: "FREQ=WEEKLY;COUNT=3", repeatFrom: SCHEDULE }],
    ]);
  });

  it("keeps its date when none has passed, or it doesn't repeat", () => {
    const weekly = series(at("2026-12-22"), "FREQ=WEEKLY");
    const once = series(at("2026-12-01"), "");

    expect(plain(makeTask(weekly, [], "2026-12-10", madrid))).toEqual([setTask]);
    expect(plain(makeTask(once, [], "2026-12-10", madrid))).toEqual([setTask]);
  });
});
