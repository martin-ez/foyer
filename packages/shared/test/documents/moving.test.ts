import { create } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  type DocumentRow,
  documentRows,
  moveRows,
  moveRowsToEnd,
  movesAlong,
  stepRows,
} from "@foyer/shared/documents";
import { ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const home = "home";
const { TEXT, HEADING, SMALL_HEADING } = LineKind;

function rowsOf(...ids: string[]): DocumentRow[] {
  return linesOf(...ids.map((id): [string, LineKind] => [id, TEXT]));
}

function linesOf(...lines: [string, LineKind][]): DocumentRow[] {
  return documentRows(
    home,
    [],
    lines.map(([id, kind], index) =>
      create(LineSchema, {
        id,
        kind,
        parentId: home,
        position: String.fromCharCode(65 + index),
      }),
    ),
  );
}

function orderAfter(rows: readonly DocumentRow[], changes: readonly ChangeValue[]): string {
  const positions = new Map(rows.map(({ id, position }) => [id, position]));
  for (const { case: kind, value } of changes) {
    if (kind !== "move") throw new Error(`${kind} isn't a move.`);
    expect(value.parentId).toBe(home);
    positions.set(value.id, value.position);
  }
  return [...positions]
    .sort(([, one], [, other]) => (one < other ? -1 : 1))
    .map(([id]) => id)
    .join("");
}

describe("what moves along with a row", () => {
  const rows = linesOf(
    ["a", TEXT],
    ["H", HEADING],
    ["b", TEXT],
    ["s", SMALL_HEADING],
    ["c", TEXT],
    ["t", SMALL_HEADING],
    ["d", TEXT],
    ["I", HEADING],
  );

  it.each([
    ["a", "a"],
    ["H", "Hbsctd"],
    ["s", "sc"],
    ["t", "td"],
    ["I", "I"],
    ["elsewhere", ""],
  ])("is, for %s, %j", (id, along) => {
    expect(movesAlong(rows, id).join("")).toBe(along);
  });
});

describe("moving several rows", () => {
  const document = { id: home, rows: rowsOf(..."abcdef") };
  const moved = (ids: string, after: string | null) =>
    orderAfter(document.rows, moveRows(document, [...ids], after));

  it.each<[string, string | null, string]>([
    ["b", "d", "acdbef"],
    ["ab", "d", "cdabef"],
    ["ef", null, "efabcd"],
    ["be", "c", "acbedf"],
    ["fa", "c", "bcfade"],
    ["xy", "a", "axybcdef"],
  ])("puts %s after %s", (ids, after, order) => {
    expect(moved(ids, after)).toBe(order);
  });

  it.each<[string, string | null]>([
    ["b", "a"],
    ["bc", "a"],
    ["ab", null],
  ])("changes nothing for %s after %s, where they are", (ids, after) => {
    expect(moveRows(document, [...ids], after)).toEqual([]);
  });

  it("makes room among rows that share a position", () => {
    const rows = documentRows(
      home,
      [create(ItemSchema, { id: "b", parentId: home, position: "B" })],
      ["a", "c"].map((id) => create(LineSchema, { id, parentId: home, position: "B" })),
    );
    expect(orderAfter(rows, moveRows({ id: home, rows }, ["x", "y"], "a"))).toBe("axybc");
  });

  it("puts them at the end of a document", () => {
    expect(orderAfter(document.rows, moveRowsToEnd(document, ["b", "x"]))).toBe("acdefbx");
    expect(orderAfter([], moveRowsToEnd({ id: home, rows: [] }, ["x", "y"]))).toBe("xy");
    expect(moveRowsToEnd(document, ["e", "f"])).toEqual([]);
  });
});

describe("moving rows a step", () => {
  const document = { id: home, rows: rowsOf(..."abcdef") };
  const stepped = (ids: string, way: "up" | "down") =>
    orderAfter(document.rows, stepRows(document, [...ids], way));

  it.each<[string, "up" | "down", string]>([
    ["c", "up", "acbdef"],
    ["b", "up", "bacdef"],
    ["c", "down", "abdcef"],
    ["cd", "up", "acdbef"],
    ["dc", "down", "abecdf"],
    ["bd", "up", "bdacef"],
    ["bd", "down", "acebdf"],
  ])("moves %s %s, past one row and together", (ids, way, order) => {
    expect(stepped(ids, way)).toBe(order);
  });

  it.each<[string, "up" | "down", string]>([
    ["d", "up", "dabcef"],
    ["e", "up", "aebcdf"],
    ["a", "down", "bcdaef"],
    ["cd", "up", "cdabef"],
  ])("moves %s %s past those that aren't shown, and past the next that is", (ids, way, order) => {
    const shown = rowsOf(..."adef");
    expect(orderAfter(document.rows, stepRows(document, [...ids], way, shown))).toBe(order);
  });

  it("changes nothing at the start or the end", () => {
    expect(stepRows(document, ["a", "c"], "up")).toEqual([]);
    expect(stepRows(document, ["f"], "down")).toEqual([]);
  });
});
