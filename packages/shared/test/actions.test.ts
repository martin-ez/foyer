import { create } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  type DocumentRow,
  documentRows,
  holdsOf,
  isId,
  newId,
  newRow,
  titleAndRest,
  turnIntoItem,
  turnsIntoText,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type Item,
  ItemSchema,
  type Tick,
  TickSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { describe, expect, it } from "vitest";

const home = "home";

const item = (id: string, position: string, task = false): Item =>
  create(ItemSchema, { id, parentId: home, position, title: id, task });

const line = (id: string, position: string, kind = LineKind.TEXT, text = id): Line =>
  create(LineSchema, { id, parentId: home, position, kind, text });

const rowsOf = (items: Item[], lines: Line[]) => documentRows(home, items, lines);

function orderAfter(rows: readonly DocumentRow[], changes: readonly ChangeValue[]): string[] {
  const positions = new Map(rows.map(({ id, position }) => [id, position]));
  for (const { case: kind, value } of changes) {
    if (kind === "move") positions.set(value.id, value.position);
    if (kind === "itemCreate") positions.set(value.itemId, value.position);
    if (kind === "lineCreate" && value.parentId === home) {
      positions.set(value.lineId, value.position);
    }
  }
  return [...positions]
    .sort(([idA, a], [idB, b]) => (a === b ? (idA < idB ? -1 : 1) : a < b ? -1 : 1))
    .map(([id]) => id);
}

describe("a document's rows", () => {
  it("are its items and lines in order, without what's off its rows or elsewhere", () => {
    const elsewhere = create(LineSchema, { id: "x", parentId: "other", position: "A" });

    const rows = rowsOf(
      [item("b", "B"), item("dinner", "")],
      [line("c", "C"), line("a", "A"), elsewhere],
    );

    expect(rows.map(({ is, id }) => [is, id])).toEqual([
      ["line", "a"],
      ["item", "b"],
      ["line", "c"],
    ]);
  });
});

describe("a new row", () => {
  const rows = rowsOf(
    [item("task", "C", true), item("plan", "D")],
    [
      line("bullet", "A", LineKind.BULLET),
      line("number", "B", LineKind.NUMBER),
      line("heading", "E", LineKind.HEADING),
    ],
  );

  it.each([
    ["bullet", LineKind.BULLET],
    ["number", LineKind.NUMBER],
    ["plan", LineKind.TEXT],
    ["heading", LineKind.TEXT],
    [null, LineKind.TEXT],
  ])("goes after %s, copying its kind", (after, kind) => {
    const { id, changes } = newRow(home, rows, after, "Milk");

    expect(isId(id)).toBe(true);
    expect(changes).toMatchObject([
      { case: "lineCreate", value: { lineId: id, parentId: home, kind, text: "Milk" } },
    ]);
    const order = orderAfter(rows, changes);
    expect(order.indexOf(id)).toBe(after === null ? 0 : order.indexOf(after) + 1);
  });

  it("is a task after a task, with what its title can't hold inside", () => {
    const { id, changes } = newRow(home, rows, "task", "Ask [](item:1)");

    expect(changes).toMatchObject([
      { case: "itemCreate", value: { itemId: id, title: "Ask", task: true } },
      { case: "lineCreate", value: { parentId: id, text: "Ask [](item:1)" } },
    ]);
    expect(orderAfter(rows, changes)).toEqual(["bullet", "number", "task", id, "plan", "heading"]);
  });
});

describe("turning a line into an item", () => {
  it.each<[string, string, string]>([
    ["Call the plumber", "Call the plumber", ""],
    ["Call the plumber. The tap drips", "Call the plumber.", "The tap drips"],
    ["Is it cold? **Very** cold.", "Is it cold?", "**Very** cold."],
    ["Meet at 9 a.m. in town", "Meet at 9 a.m. in town", ""],
    [
      "Read [this](https://example.com) now",
      "Read this now",
      "Read [this](https://example.com) now",
    ],
    ["Trip. See [](item:1)", "Trip.", "See [](item:1)"],
    ["", "", ""],
  ])("keeps the first sentence of %j as its title", (text, title, inside) => {
    expect(titleAndRest(text, "sentence")).toEqual({ title, inside });
  });

  it("keeps every word of a task as its title, up to a title's limit", () => {
    expect(titleAndRest("Call the plumber. The tap drips", "all")).toEqual({
      title: "Call the plumber. The tap drips",
      inside: "",
    });
    const { title, inside } = titleAndRest(`${"word ".repeat(150)}end`, "all");
    expect(title.length).toBeLessThanOrEqual(500);
    expect(title.endsWith("word")).toBe(true);
    expect(`${title} ${inside}`).toBe(`${"word ".repeat(150)}end`);
  });

  it("puts the rest inside it as text", () => {
    const text = line("a", "A", LineKind.TEXT, "Trip. Book the train");

    expect(turnIntoItem(text, false)).toMatchObject([
      { case: "lineTurnIntoItem", value: { lineId: "a", title: "Trip.", task: false } },
      {
        case: "lineCreate",
        value: { parentId: "a", kind: LineKind.TEXT, text: "Book the train" },
      },
    ]);
    expect(turnIntoItem(text, true)).toMatchObject([
      { case: "lineTurnIntoItem", value: { title: "Trip. Book the train", task: true } },
    ]);
  });
});

describe("what an item holds", () => {
  const [page, other] = [newId(), newId()];
  const nothing = { rows: false, ticks: false, links: false };
  const byId = <Row extends { id: string }>(rows: Row[]) =>
    new Map(rows.map((row) => [row.id, row]));
  const among = (items: Item[], lines: Line[] = [], ticks: Tick[] = []) => ({
    item: byId([item(page, "A"), ...items]),
    line: byId(lines),
    tick: byId(ticks),
  });
  const inside = create(LineSchema, { id: other, parentId: page, text: "Dig" });
  const linksTo = (id: string) => line(other, "B", LineKind.TEXT, `See [](item:${id})`);
  const tickOf = (itemId: string) => create(TickSchema, { id: other, itemId });

  it("is its lines, its items, its ticks and the links to it", () => {
    const itemInside = create(ItemSchema, { id: other, parentId: page });
    expect(holdsOf(among([], [inside]), page)).toEqual({ ...nothing, rows: true });
    expect(holdsOf(among([itemInside]), page)).toEqual({ ...nothing, rows: true });
    expect(holdsOf(among([], [], [tickOf(page)]), page)).toEqual({ ...nothing, ticks: true });
    expect(holdsOf(among([], [linksTo(page)]), page)).toEqual({ ...nothing, links: true });
  });

  it("is nothing of what's beside it, or about something else", () => {
    const beside = among([item("b", "B")], [linksTo(newId())], [tickOf("b")]);
    expect(holdsOf(beside, page)).toEqual(nothing);
  });

  it("leaves out the lines it's told to", () => {
    expect(holdsOf(among([], [inside]), page, new Set([other]))).toEqual(nothing);
    expect(holdsOf(among([], [linksTo(page)]), page, new Set([other]))).toEqual(nothing);
  });
});

describe("turning an item back into text", () => {
  const nothing = { rows: false, ticks: false, links: false };

  it("happens only when nothing is set on it and it holds nothing", () => {
    const empty = item("a", "A");
    expect(turnsIntoText(empty, nothing)).toBe(true);
    for (const values of [
      { task: true },
      { icon: "bin" },
      { when: { starts: "2026-12-22" } },
      { space: { kind: SpaceKind.ORDINARY } },
      { budget: { kind: BudgetKind.EXPENSE } },
      { googleDescription: "Ask for Eva" },
    ]) {
      expect(turnsIntoText(create(ItemSchema, values), nothing)).toBe(false);
    }
    for (const held of ["rows", "ticks", "links"]) {
      expect(turnsIntoText(empty, { ...nothing, [held]: true })).toBe(false);
    }
  });
});
