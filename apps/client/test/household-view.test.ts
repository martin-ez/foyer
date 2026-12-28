import { create } from "@bufbuild/protobuf";
import { change, explainOnce, itemMark, newId, solvePuzzle } from "@foyer/shared";
import { HabitSchema, HandMeDownsSolvedSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { beforeEach, describe, expect, it } from "vitest";
import { itemFacts } from "../src/household/item-facts";
import { clock, me, on, PretendHousehold } from "./pretend-household";

let household: PretendHousehold;
beforeEach(() => {
  household = new PretendHousehold();
});

const facts = (id: string, since = Number.POSITIVE_INFINITY) => {
  const item = household.view.item(id);
  if (!item) throw new Error("There's no such item.");
  return itemFacts(household.view, item, { clock, since });
};

const habitOf = (colour: string) => create(HabitSchema, { colour });

describe("HouseholdView", () => {
  it("finds what's in a document, in order, and the way to it", () => {
    const shop = household.item("Shop");
    const milk = household.item("Milk", { parentId: shop, position: "b" });
    const bread = household.item("Bread", { parentId: shop, position: "a" });
    expect(household.view.rowsIn(shop).map(({ id }) => id)).toEqual([bread, milk]);
    expect(household.view.wayTo(milk)).toEqual([household.home, shop, milk]);
    expect(household.view.wayTo(newId())).toBeNull();
  });

  it("finds the daily puzzle, which is no row of Habits and has no document", () => {
    expect(household.view.puzzle).toBeUndefined();
    const read = household.item("Read", { parentId: household.habits, habit: habitOf("slate") });
    const puzzle = household.puzzle();
    expect(household.view.puzzle?.id).toBe(puzzle);
    expect(household.view.rowsIn(household.habits).map(({ id }) => id)).toEqual([read]);
    expect(household.view.wayTo(puzzle)).toBeNull();
  });

  it("shows how the daily puzzle was solved, and what was explained, before the household answers", () => {
    const { today } = clock;
    const id = household.puzzle();
    const solved = { squares: "012012012", slides: 4 };
    household.make(explainOnce(id, "rules"), explainOnce(id, "cat"), explainOnce(id, "rules"));
    household.make(solvePuzzle(id, today, solved, today));
    expect(household.view.item(id)?.habit?.puzzle?.explained).toEqual(["rules", "cat"]);
    expect(household.view.ticksOf(id)).toMatchObject([{ occurrence: today, solved }]);
  });

  it("adds another game of the daily puzzle to the day's tick, whose first answer stays", () => {
    const { today } = clock;
    const id = household.puzzle();
    const untangled = { squares: "012012012", slides: 4 };
    const handedDown = {
      handMeDowns: create(HandMeDownsSolvedSchema, { letters: "012", places: "210" }),
    };
    household.make(solvePuzzle(id, today, untangled, today));
    const [first] = household.view.ticksOf(id);
    household.make(solvePuzzle(id, today, handedDown, today));
    household.make(solvePuzzle(id, today, { ...untangled, slides: 9 }, today));
    const ticks = household.view.ticksOf(id);
    expect(ticks).toMatchObject([{ id: first?.id, solved: { ...untangled, ...handedDown } }]);
    expect(ticks[0]?.doneAt).toEqual(first?.doneAt);
  });

  it("gives the same rows for a document nothing changed in", () => {
    const [shop, trip] = [household.item("Shop"), household.item("Trip")];
    household.item("Milk", { parentId: shop });
    household.item("Tickets", { parentId: trip });
    const before = [household.view.rowsIn(shop), household.view.rowsIn(trip)];
    household.item("Bread", { parentId: shop });
    expect(household.view.rowsIn(shop)).not.toBe(before[0]);
    expect(household.view.rowsIn(trip)).toBe(before[1]);
  });

  it("finds the documents that mention an item, as links to it come and go", () => {
    const [shop, trip] = [household.item("Shop"), household.item("Trip")];
    const lineId = newId();
    const text = `Before the [](${itemMark(shop)})`;
    const line = { lineId, parentId: trip, kind: LineKind.TEXT, text };
    household.make(change({ case: "lineCreate", value: line }));
    expect(household.view.mentionsOf(shop)).toEqual([trip]);
    expect(household.view.mentionsOf(trip)).toEqual([]);
    household.make(change({ case: "lineSetText", value: { lineId, text: "Later" } }));
    expect(household.view.mentionsOf(shop)).toEqual([]);
  });
});

describe("itemFacts", () => {
  it("says what's inside: nothing, tasks to unfold, or something else", () => {
    const shop = household.item("Shop");
    expect(facts(shop).inside).toBe("nothing");
    household.make(
      change({
        case: "lineCreate",
        value: { lineId: newId(), parentId: shop, kind: LineKind.TEXT, text: "By bus" },
      }),
    );
    expect(facts(shop).inside).toBe("something");
    household.item("Milk", { parentId: shop });
    expect(facts(shop).inside).toBe("tasks");
  });

  it("says when it is, that it's late, and who ticked it", () => {
    const late = household.item("Bins", { when: on("2026-12-20") });
    expect(facts(late).details).toMatchObject({ when: "Sun 20 Dec", late: true });
    expect(facts(late).tickedBy).toBeNull();
    household.tick(late);
    expect(facts(late).tickedBy).toBe(me);
    expect(facts(late).details.late).toBeUndefined();
  });

  it("says when it is apart from how often it comes", () => {
    const boiler = household.item("Boiler", { when: on("2026-12-26"), repeat: "FREQ=YEARLY" });
    expect(facts(boiler).details).toEqual({ when: "Sat 26 Dec", often: "every year" });
  });

  it("has the icon someone picked as its mark, unless this app doesn't know it", () => {
    const mark = (icon: string) => facts(household.item("Cake", { task: false, icon })).mark.kind;
    expect(mark("cake")).toBe("icon");
    expect(mark("from-a-later-foyer")).toBe("page");
  });
});
