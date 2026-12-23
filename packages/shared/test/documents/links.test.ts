import { create } from "@bufbuild/protobuf";
import { linkAlone, linkChoices, mentionsOf } from "@foyer/shared/documents";
import { type Item, ItemSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

describe("a line with nothing but a link", () => {
  it.each([
    ["[](item:goose)", "goose"],
    [" [](item:goose) ", "goose"],
    ["See [](item:goose)", null],
    ["[](item:goose)[](item:menu)", null],
    ["[the goose](item:goose)", null],
    ["[](https://example.com)", null],
    ["", null],
  ])("is %j: %s", (text, id) => {
    expect(linkAlone({ kind: LineKind.TEXT, text })).toBe(id);
  });

  it("is only ever text", () => {
    expect(linkAlone({ kind: LineKind.BULLET, text: "[](item:goose)" })).toBeNull();
  });
});

describe("where an item is mentioned", () => {
  const line = (id: string, parentId: string, position: string, text: string) =>
    create(LineSchema, { id, parentId, position, text });

  it("is each document that links to it once, but not its own", () => {
    const lines = [
      line("1", "menu", "C", "See [](item:goose)"),
      line("2", "trip", "A", "[](item:goose)"),
      line("3", "menu", "B", "[](item:goose) and [](item:goose)"),
      line("4", "goose", "A", "[](item:goose)"),
      line("5", "notes", "A", "item:goose"),
      line("6", "other", "A", "[](item:gooseberry)"),
    ];
    expect(mentionsOf(lines, "goose")).toEqual(["trip", "menu"]);
  });
});

describe("what someone can link to", () => {
  const item = (id: string, title: string, parentId: string, spaceId = "home"): Item =>
    create(ItemSchema, { id, title, parentId, spaceId });
  const page = item("page", "Dinner", "home");
  const items = [
    page,
    create(ItemSchema, { id: "home", title: "Dining", spaceId: "home", space: {} }),
    item("1", "Dinner in Rome", "trip", "travel"),
    item("2", "Birthday dinner", "deeper"),
    item("3", "Dinner music", "deeper"),
    item("4", "Dinner menu", "home"),
    item("5", "Dinner table", "page"),
    item("6", "Dinner plates", "page"),
    item("7", "", "page"),
    item("8", "Goose", "page"),
  ];
  const chosen = (typed: string, most = 10) =>
    linkChoices(items, typed, page, most).map(({ id }) => id);

  it("has the words typed in its name, nearest first, and is never a space or the page", () => {
    expect(chosen("din")).toEqual(["6", "5", "4", "3", "2", "1"]);
    expect(chosen(" GOOSE ")).toEqual(["8"]);
    expect(chosen("nowhere")).toEqual([]);
  });

  it("is only the first few", () => {
    expect(chosen("din", 3)).toEqual(["6", "5", "4"]);
    expect(chosen("", 1)).toEqual(["8"]);
  });

  it("puts a word that starts as typed before one that only holds it", () => {
    const same = [
      item("1", "Tea", "page"),
      item("2", "Steal", "page"),
      item("3", "Ice tea", "page"),
    ];
    expect(linkChoices(same, "tea", page, 3).map(({ id }) => id)).toEqual(["3", "1", "2"]);
  });
});
