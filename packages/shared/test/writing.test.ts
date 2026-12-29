import { create } from "@bufbuild/protobuf";
import {
  addPicture,
  addRow,
  addRows,
  addTask,
  type ChangeValue,
  type DocumentRow,
  documentRows,
  isId,
  joinToAbove,
  leaveRow,
  openLine,
  putInside,
  type RowKind,
  stopTask,
  takeOut,
  turnRow,
  typedStart,
} from "@foyer/shared";
import { type Item, ItemSchema, WhenSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const { TEXT, HEADING, SMALL_HEADING, BULLET, NUMBER, PICTURE } = LineKind;
const home = "home";
const nothing = { rows: false, ticks: false, links: false };

type Row = Partial<Item> | Partial<Line>;

const item = (id: string, values: Partial<Item> = {}) => ({ title: id, ...values, id });
const task = (id: string, values: Partial<Item> = {}) => item(id, { task: true, ...values });
const line = (id: string, values: Partial<Line> = {}) => ({ text: id, kind: TEXT, ...values, id });

function rowsOf(...values: Row[]): DocumentRow[] {
  const items: Item[] = [];
  const lines: Line[] = [];
  values.forEach((value, index) => {
    const place = { parentId: home, position: String.fromCharCode(65 + index) };
    if ("title" in value) items.push(create(ItemSchema, { ...value, ...place } as Item));
    else lines.push(create(LineSchema, { ...value, ...place } as Line));
  });
  return documentRows(home, items, lines);
}

const only = (value: Row) => rowsOf(value)[0] as DocumentRow;
const turned = (value: Row, kind: RowKind, holds = nothing) =>
  turnRow({ id: home, rows: rowsOf(value) }, only(value), kind, holds);
const positionIn = (change?: ChangeValue) =>
  change?.value && "position" in change.value ? change.value.position : "";
const casesOf = (changes: readonly ChangeValue[]) => changes.map(({ case: kind }) => kind);

describe("the way a line starts", () => {
  it.each<[string, RowKind, string]>([
    ["[] Milk", "task", "Milk"],
    ["\\[ \\] Milk", "task", "Milk"],
    ["# Food", HEADING, "Food"],
    ["## Food", SMALL_HEADING, "Food"],
    ["- Milk and **eggs**", BULLET, "Milk and **eggs**"],
    ["1. Milk", NUMBER, "Milk"],
    ["- ", BULLET, ""],
  ])("turns %j into another kind", (text, kind, rest) => {
    expect(typedStart(text)).toEqual({ kind, text: rest });
  });

  it.each(["", "Milk", "-Milk", "### Food", "2. Milk", "a - b", "#food"])(
    "leaves %j as it is",
    (text) => {
      expect(typedStart(text)).toBeNull();
    },
  );
});

describe("turning a row into another kind", () => {
  it("changes a line's kind, or makes it a task", () => {
    expect(turned(line("a"), HEADING)?.changes).toMatchObject([
      { case: "lineSetKind", value: { lineId: "a", kind: HEADING } },
    ]);
    expect(turned(line("a"), TEXT)?.changes).toEqual([]);
    expect(turned(line("a"), "task")).toMatchObject({
      id: "a",
      changes: [{ case: "lineTurnIntoItem", value: { lineId: "a", title: "a", task: true } }],
    });
  });

  it("makes an item a task, whatever it holds", () => {
    const holds = { ...nothing, rows: true };
    expect(turned(item("a"), "task", holds)?.changes).toMatchObject([
      { case: "itemSetTask", value: { itemId: "a", task: true } },
    ]);
    expect(turned(task("a"), "task")?.changes).toEqual([]);
  });

  it("turns a task that holds nothing into a line, keeping its id", () => {
    const text = turned(task("a"), TEXT);
    expect(text?.id).toBe("a");
    expect(casesOf(text?.changes ?? [])).toEqual(["itemSetTask", "itemTurnIntoText"]);
    expect(turned(task("a"), BULLET)?.changes.at(-1)).toMatchObject({
      case: "lineSetKind",
      value: { lineId: "a", kind: BULLET },
    });
  });

  it("makes a line in the place of a task without words", () => {
    const rows = rowsOf(line("a"), task("b", { title: "" }), line("c"));
    const written = turnRow({ id: home, rows }, rows[1] as DocumentRow, TEXT, nothing);
    expect(isId(written?.id ?? "")).toBe(true);
    expect(written?.changes).toMatchObject([
      { case: "delete", value: { id: "b" } },
      { case: "lineCreate", value: { lineId: written?.id, parentId: home, kind: TEXT } },
    ]);
    const position = positionIn(written?.changes[1]);
    expect(position > "A" && position < "C").toBe(true);
  });

  it.each<[string, Row, typeof nothing]>([
    ["an item with something inside", task("a"), { ...nothing, rows: true }],
    ["an item with an icon", item("a", { icon: "bin" }), nothing],
    ["a picture", line("a", { kind: PICTURE }), nothing],
    ["a kind of line it doesn't know", line("a", { kind: 99 as LineKind }), nothing],
  ])("leaves %s as it is", (_, row, holds) => {
    expect(turned(row, HEADING, holds)).toBeNull();
  });
});

describe("making a task something else", () => {
  const stopped = (value: Row, holds = nothing) => {
    const row = only(value);
    return row.is === "item" ? casesOf(stopTask(row.item, holds)) : [];
  };

  it("turns it into text only when nothing else keeps it an item", () => {
    expect(stopped(task("a"))).toEqual(["itemSetTask", "itemTurnIntoText"]);
    expect(stopped(task("a", { title: "" }))).toEqual(["itemSetTask"]);
    expect(stopped(task("a"), { ...nothing, rows: true })).toEqual(["itemSetTask"]);
    expect(stopped(task("a", { icon: "bin" }))).toEqual(["itemSetTask"]);
  });
});

describe("joining a line to the one above", () => {
  it("puts its words after the other's, with their styles", () => {
    const rows = rowsOf(line("a", { text: "**Milk**" }), line("b", { text: "**and** eggs" }));
    expect(joinToAbove(rows, "b")).toMatchObject({
      id: "a",
      changes: [
        { case: "lineSetText", value: { lineId: "a", text: "**Milkand** eggs" } },
        { case: "delete", value: { id: "b" } },
      ],
    });
  });

  it("only takes an empty line away under an item or a picture", () => {
    for (const above of [task("a"), line("a", { kind: PICTURE })]) {
      expect(joinToAbove(rowsOf(above, line("b")), "b")).toBeNull();
      expect(joinToAbove(rowsOf(above, line("b", { text: "" })), "b")).toMatchObject({
        id: "a",
        changes: [{ case: "delete", value: { id: "b" } }],
      });
    }
  });

  it("does nothing to the first row, to an item, or past a line's limit", () => {
    const rows = rowsOf(line("a", { text: "a".repeat(9_999) }), line("b", { text: "bc" }));
    expect(joinToAbove(rows, "a")).toBeNull();
    expect(joinToAbove(rows, "b")).toBeNull();
    expect(joinToAbove(rowsOf(line("a"), task("b")), "b")).toBeNull();
  });
});

describe("moving a row between documents", () => {
  const inside = (...ids: string[]) =>
    documentRows(
      "a",
      ids.map((id, index) =>
        create(ItemSchema, { id, parentId: "a", position: String.fromCharCode(66 + index) }),
      ),
      [],
    );

  it("puts it at the end of the item above", () => {
    const put = putInside(rowsOf(task("a"), task("b")), ["b"], () => inside("x", "y"));
    expect(put).toMatchObject({
      parentId: "a",
      changes: [{ case: "move", value: { id: "b", parentId: "a" } }],
    });
    expect(positionIn(put?.changes[0]) > "C").toBe(true);
  });

  it("puts it nowhere without an item right above", () => {
    expect(putInside(rowsOf(line("a"), task("b")), ["b"], () => [])).toBeNull();
    expect(putInside(rowsOf(task("b")), ["b"], () => [])).toBeNull();
  });

  it("takes it out to the place after the item it was in", () => {
    const [change] = takeOut({ id: home, rows: rowsOf(task("a"), task("c")) }, "a", ["x"]);
    expect(change).toMatchObject({ case: "move", value: { id: "x", parentId: home } });
    expect(positionIn(change) > "A" && positionIn(change) < "B").toBe(true);
  });

  it("moves several together, in the order they were in", () => {
    const rows = rowsOf(task("a"), task("b"), line("c"), task("d"));
    const put = putInside(rows, ["b", "d"], () => []);
    const [one, other] = put?.changes ?? [];
    expect(put?.parentId).toBe("a");
    expect([one, other]).toMatchObject([{ value: { id: "b" } }, { value: { id: "d" } }]);
    expect(positionIn(one) < positionIn(other)).toBe(true);
  });
});

describe("adding a picture", () => {
  const picture = { pictureId: "1", width: 4, height: 3 };

  it("puts it on a line of its own after the row someone is on, or first", () => {
    const rows = rowsOf(line("a"), line("b"));
    const { id, changes } = addPicture({ id: home, rows }, "a", picture);
    const value = { lineId: id, parentId: home, kind: PICTURE, picture };
    expect(changes).toMatchObject([{ case: "lineCreate", value }]);
    const placeOf = ({ changes: [made] }: { changes: ChangeValue[] }) =>
      made?.case === "lineCreate" ? made.value.position : "";
    const [after, first] = [
      placeOf({ changes }),
      placeOf(addPicture({ id: home, rows }, null, picture)),
    ];
    expect(first < "A" && "A" < after && after < "B").toBe(true);
  });

  it("puts it in place of a line of text without words", () => {
    const rows = rowsOf(line("a"), line("b", { text: "" }));
    expect(addPicture({ id: home, rows }, "b", picture).changes).toMatchObject([
      { case: "delete", value: { id: "b" } },
      { case: "lineCreate" },
    ]);
  });
});

describe("adding a row", () => {
  const added = (...rows: Row[]) => addRow({ id: home, rows: rowsOf(...rows) }, false);

  it("copies the last row, and goes to it when it has no words yet", () => {
    expect(added(task("a")).changes).toMatchObject([{ case: "itemCreate", value: { task: true } }]);
    expect(added(line("a", { kind: BULLET })).changes).toMatchObject([
      { case: "lineCreate", value: { kind: BULLET, text: "" } },
    ]);
    expect(added().changes).toMatchObject([{ case: "lineCreate", value: { kind: TEXT } }]);
    expect(added(line("a"), line("b", { text: "" }))).toEqual({ id: "b", changes: [] });
    expect(added(line("a"), task("b", { title: "" }))).toEqual({ id: "b", changes: [] });
    expect(added(line("a", { kind: PICTURE, text: "" })).changes).toHaveLength(1);
  });

  it("copies the last row that's shown, and goes right after it", () => {
    const rows = rowsOf(line("a", { kind: BULLET }), task("b", { title: "" }));
    const { id, changes } = addRow({ id: home, rows }, false, rows.slice(0, 1));
    expect(id).not.toBe("b");
    expect(changes).toMatchObject([{ case: "lineCreate", value: { kind: BULLET } }]);
    const position = positionIn(changes[0]);
    expect(position > "A" && position < "B").toBe(true);
  });

  it("starts an empty Inbox with a task", () => {
    expect(addRow({ id: home, rows: [] }, true).changes).toMatchObject([
      { case: "itemCreate", value: { parentId: home, task: true } },
    ]);
    expect(addRow({ id: home, rows: rowsOf(line("a")) }, true).changes).toMatchObject([
      { case: "lineCreate" },
    ]);
  });

  it("goes on with a task after an event in the Inbox, and only there", () => {
    const when = create(WhenSchema, { starts: "2026-12-29T15:30" });
    const rows = rowsOf(item("a", { when }));
    const { changes } = addRow({ id: home, rows }, true);
    expect(changes).toMatchObject([{ case: "itemCreate", value: { parentId: home, task: true } }]);
    expect(positionIn(changes[0]) > (rows[0]?.position ?? "")).toBe(true);

    expect(addRow({ id: home, rows }, false).changes).toMatchObject([{ case: "lineCreate" }]);
    const page = rowsOf(item("a"));
    expect(addRow({ id: home, rows: page }, true).changes).toMatchObject([{ case: "lineCreate" }]);
  });
});

describe("adding a task", () => {
  const added = (...rows: Row[]) => {
    const { id, changes } = addTask({ id: home, rows: rowsOf(...rows) }, "Passport");
    const [made] = changes;
    if (made?.case !== "itemCreate") throw new Error("No task was made.");
    expect(made.value).toMatchObject({ itemId: id, parentId: home, title: "Passport", task: true });
    return made.value.position ?? "";
  };

  it("goes after the last row with words, before one still without", () => {
    const rows = [line("a"), line("b", { text: "" })];
    const [first, empty] = rowsOf(...rows).map(({ position }) => position);

    expect(added()).not.toBe("");
    expect(added(line("a")) > (first ?? "")).toBe(true);
    expect(added(...rows) > (first ?? "")).toBe(true);
    expect(added(...rows) < (empty ?? "")).toBe(true);
  });
});

describe("rows added together", () => {
  const added = (rows: Row[], after?: string | null) => {
    const made = addRows(
      { id: home, rows: rowsOf(...rows) },
      [
        { kind: HEADING, text: "Food" },
        { kind: "task", text: "Buy [cheese](https://foyer.example)" },
        { kind: "page", text: "Ideas" },
      ],
      after,
    );
    const placed = rowsOf(...rows).map(({ id, position }) => ({ id, position }));
    for (const { case: kind, value } of made.changes) {
      if (kind === "itemCreate" && value.parentId === home) {
        placed.push({ id: value.itemId, position: value.position });
      }
      if (kind === "lineCreate" && value.parentId === home) {
        placed.push({ id: value.lineId, position: value.position });
      }
    }
    const names = new Map(made.ids.map((id, index) => [id, String(index + 1)]));
    const order = placed.sort((a, b) => (a.position < b.position ? -1 : 1));
    return { ...made, order: order.map(({ id }) => names.get(id) ?? id).join(" ") };
  };

  it("go one after another, after a row, at the start or at the end", () => {
    const rows = [line("a"), line("b"), line("c", { text: "" })];
    expect(added(rows, "a").order).toBe("a 1 2 3 b c");
    expect(added(rows, null).order).toBe("1 2 3 a b c");
    expect(added(rows).order).toBe("a b 1 2 3 c");
    expect(added([]).order).toBe("1 2 3");
  });

  it("are what each of them is, with what a title can't hold inside", () => {
    const { ids, changes } = added([]);
    expect(changes).toMatchObject([
      { case: "lineCreate", value: { lineId: ids[0], kind: HEADING, text: "Food" } },
      { case: "itemCreate", value: { itemId: ids[1], title: "Buy cheese", task: true } },
      {
        case: "lineCreate",
        value: { parentId: ids[1], text: "Buy [cheese](https://foyer.example)" },
      },
      { case: "itemCreate", value: { itemId: ids[2], title: "Ideas", task: false } },
    ]);
  });
});

describe("opening a line of text", () => {
  it("keeps its first sentence as the title, with the rest and a new line inside", () => {
    const text = "The leak is back. The plumber comes on Monday.";
    const { id, changes } = openLine(create(LineSchema, { id: "a", parentId: home, text }));
    expect(changes).toMatchObject([
      { case: "lineTurnIntoItem", value: { lineId: "a", title: "The leak is back.", task: false } },
      { case: "lineCreate", value: { parentId: "a", text: "The plumber comes on Monday." } },
      { case: "lineCreate", value: { lineId: id, parentId: "a", text: "" } },
    ]);
  });
});

describe("leaving a row", () => {
  const left = (id: string, made: string[], ...rows: Row[]) =>
    leaveRow(rowsOf(...rows), id, new Set(made), nothing).map((change) => {
      return [change.case, change.value && "id" in change.value ? change.value.id : ""];
    });
  const empty = (id: string) => line(id, { text: "" });

  it("takes away a line without words, and keeps one with some", () => {
    expect(left("b", [], line("a"), empty("b"), line("c"))).toEqual([["delete", "b"]]);
    expect(left("a", ["a"], line("a"))).toEqual([]);
    expect(left("a", [], line("a", { kind: PICTURE, text: "" }))).toEqual([]);
  });

  it("takes the empty lines someone left at the end, and none between two others", () => {
    const made = ["b", "c"];
    expect(left("c", made, line("a"), empty("b"), empty("c"))).toEqual([
      ["delete", "c"],
      ["delete", "b"],
    ]);
    expect(left("c", made, line("a"), empty("b"), empty("c"), line("d"))).toEqual([
      ["delete", "c"],
    ]);
    expect(left("c", ["c"], line("a"), empty("b"), empty("c"))).toEqual([["delete", "c"]]);
  });

  it("asks for an item that holds nothing to be text again", () => {
    expect(left("a", [], item("a"))).toEqual([["itemTurnIntoText", ""]]);
    expect(left("a", [], item("a", { icon: "bin" }))).toEqual([]);
    expect(leaveRow(rowsOf(item("a")), "a", new Set(), { ...nothing, rows: true }).length).toBe(0);
  });

  it("takes away a new task nobody named, and keeps any other", () => {
    expect(left("a", ["a"], task("a", { title: "" }))).toEqual([["delete", "a"]]);
    expect(left("a", [], task("a", { title: "" }))).toEqual([]);
    expect(left("a", ["a"], task("a"))).toEqual([]);
  });
});
