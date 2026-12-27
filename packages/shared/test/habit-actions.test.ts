import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import {
  addHabit,
  changeHabitColour,
  type DocumentRow,
  deleteHabit,
  documentRows,
  isGoingOn,
  leaveRow,
  startHabitAgain,
  turnRow,
} from "@foyer/shared";
import {
  type Item,
  ItemSchema,
  RepeatFrom,
  WhenSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const habits = "habits";
const nothing = { rows: false, ticks: false, links: false };
const endedAt = timestampFromDate(new Date("2026-11-20"));

const habit = (id: string, position: string, values: Partial<Item> = {}, colour = "sage"): Item =>
  Object.assign(
    create(ItemSchema, { id, parentId: habits, position, title: id, habit: { colour } }),
    values,
  );
const ended = (id: string, position: string, colour: string) =>
  create(ItemSchema, { id, parentId: habits, position, title: id, habit: { colour, endedAt } });
const document = (...items: Item[]) => ({ id: habits, rows: documentRows(habits, items, []) });

describe("adding a habit", () => {
  it("puts it last, in the colour the fewest of those going on have", () => {
    const all = document(
      habit("read", "A", {}, "terracotta"),
      ended("shower", "B", "sage"),
      habit("run", "C", {}, "berry"),
    );
    const { id, changes } = addHabit(all, "Stretch");
    expect(changes).toMatchObject([
      {
        case: "itemCreate",
        value: { itemId: id, parentId: habits, title: "Stretch", habit: { colour: "sage" } },
      },
    ]);
    const [made] = changes;
    expect(made?.case === "itemCreate" && made.value.position > "C").toBe(true);
    expect(made?.case === "itemCreate" && made.value.task).toBe(false);
  });
});

describe("deleting a habit", () => {
  const dated = habit("run", "A", {
    when: create(WhenSchema, { starts: "2026-12-21" }),
    repeat: "FREQ=DAILY",
    repeatFrom: RepeatFrom.SCHEDULE,
  });

  it("ends one that was done, without its date or what's on its page", () => {
    const changes = deleteHabit(dated, { isTicked: true, inside: ["note", "line"] });
    expect(changes).toMatchObject([
      { case: "habitSetEnded", value: { itemId: "run", ended: true } },
      { case: "itemSetRepeat", value: { itemId: "run", repeat: "" } },
      { case: "itemSetWhen", value: { itemId: "run" } },
      { case: "delete", value: { id: "note" } },
      { case: "delete", value: { id: "line" } },
    ]);
    const [, , clears] = changes;
    expect(clears?.case === "itemSetWhen" && clears.value.when).toBeUndefined();
  });

  it("takes one that never was, or that ended already, away altogether", () => {
    const gone = [{ case: "delete", value: { id: "run" } }];
    expect(deleteHabit(dated, { isTicked: false, inside: ["note"] })).toMatchObject(gone);
    const over = ended("run", "A", "sage");
    expect(deleteHabit(over, { isTicked: true, inside: [] })).toMatchObject(gone);
  });
});

describe("a habit that was deleted", () => {
  it("isn't going on, and starts again at the end of the list", () => {
    const over = ended("shower", "A", "teal");
    expect([isGoingOn(over), isGoingOn(habit("read", "B"))]).toEqual([false, true]);
    expect(startHabitAgain("shower", document(over, habit("read", "B")))).toMatchObject([
      { case: "habitSetEnded", value: { itemId: "shower", ended: false } },
      { case: "move", value: { id: "shower", parentId: habits } },
    ]);
    expect(
      startHabitAgain("shower", document(habit("read", "A"), { ...over, position: "B" })),
    ).toHaveLength(1);
  });

  it("has a colour like any other", () => {
    expect(changeHabitColour("shower", "moss")).toMatchObject({
      case: "habitSetColour",
      value: { itemId: "shower", colour: "moss" },
    });
  });
});

describe("a habit among the rows of a document", () => {
  const rowOf = (item: Item) => document(item).rows[0] as DocumentRow;

  it("never turns into anything else", () => {
    const read = habit("read", "A");
    for (const kind of [LineKind.TEXT, LineKind.BULLET, "task"] as const) {
      expect(turnRow(document(read), rowOf(read), kind, nothing)).toBeNull();
    }
  });

  it("goes once its person leaves it without a title or ticks", () => {
    const blank = habit("read", "A", { title: "" });
    const leave = (item: Item, holds = nothing) =>
      leaveRow(document(item).rows, "read", new Set(), holds);
    expect(leave(blank)).toMatchObject([{ case: "itemTurnIntoText", value: { itemId: "read" } }]);
    expect(leave(blank, { ...nothing, ticks: true })).toEqual([]);
    expect(leave(habit("read", "A"))).toEqual([]);
  });
});
