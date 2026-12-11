import {
  byPosition,
  itemDescriptionLimit,
  itemDescriptionProblem,
  itemPositionProblem,
  itemTitleLimit,
  itemTitleProblem,
  limitItemDescription,
  limitItemTitle,
  noteTitleProblem,
  positionAtEnd,
  positionsInOrder,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";

describe("itemTitleProblem", () => {
  it("refuses a blank title", () => {
    expect(itemTitleProblem("")).toBe("A title can't be blank.");
  });

  it("refuses a title over the limit, counting characters as code points", () => {
    expect(itemTitleLimit).toBe(500);
    expect(itemTitleProblem("a".repeat(501))).toBe("A title can't be longer than 500 characters.");
    expect(itemTitleProblem(`${"a".repeat(499)}🧺`)).toBe(null);
  });
});

describe("noteTitleProblem", () => {
  it("takes an empty title, which leaves the note untitled", () => {
    expect(noteTitleProblem("")).toBe(null);
  });

  it("refuses a title over the limit, as for any item", () => {
    expect(noteTitleProblem("a".repeat(501))).toBe("A title can't be longer than 500 characters.");
    expect(noteTitleProblem("Gift ideas")).toBe(null);
  });
});

describe("limitItemTitle", () => {
  it("keeps a title within the limit as it is", () => {
    expect(limitItemTitle("Buy milk")).toBe("Buy milk");
  });

  it("cuts a longer title to the limit without splitting a character", () => {
    expect(limitItemTitle(`${"a".repeat(499)}🧺🧺`)).toBe(`${"a".repeat(499)}🧺`);
  });
});

describe("itemDescriptionProblem", () => {
  it("takes an empty description, and one at the limit, counting characters as code points", () => {
    expect(itemDescriptionLimit).toBe(10_000);
    expect(itemDescriptionProblem("")).toBe(null);
    expect(itemDescriptionProblem(`${"a".repeat(9_999)}🧺`)).toBe(null);
  });

  it("refuses a description over the limit", () => {
    expect(itemDescriptionProblem("a".repeat(10_001))).toBe(
      "A description can't be longer than 10,000 characters.",
    );
  });
});

describe("limitItemDescription", () => {
  it("cuts a longer description to the limit without splitting a character", () => {
    expect(limitItemDescription(`${"a".repeat(9_999)}🧺🧺`)).toBe(`${"a".repeat(9_999)}🧺`);
    expect(limitItemDescription("Oat, if they have it")).toBe("Oat, if they have it");
  });
});

describe("itemPositionProblem", () => {
  it("takes digits and letters that don't end in 0", () => {
    expect(itemPositionProblem("V")).toBeNull();
    expect(itemPositionProblem("a0z")).toBeNull();
  });

  it.each(["", "W0", "W W", "Wé", "W".repeat(1_001)])("refuses “%s”", (position) => {
    expect(itemPositionProblem(position)).toBe(
      "An item's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.",
    );
  });
});

describe("byPosition", () => {
  it("sorts items by their positions, character by character, then by their ids", () => {
    const items = [
      { id: "c", position: "W" },
      { id: "b", position: "W" },
      { id: "a", position: "a" },
      { id: "d", position: "VV" },
    ];

    expect(items.sort(byPosition).map(({ id }) => id)).toEqual(["d", "b", "c", "a"]);
  });
});

describe("positionAtEnd", () => {
  it("starts an empty list in the middle", () => {
    expect(positionAtEnd([])).toBe("V");
  });

  it("goes after the last position, whatever order they come in, leaving out those that aren't positions", () => {
    expect(positionAtEnd(["X", "", "W", "Y0"])).toBe("Y");
  });

  it("grows a character after the last digit", () => {
    expect(positionAtEnd(["z"])).toBe("zV");
  });
});

describe("positionsInOrder", () => {
  const list = [
    { id: "milk", position: "V" },
    { id: "plants", position: "W" },
    { id: "plumber", position: "X" },
  ];

  function inOrder(ids: string[], items: { id: string; position: string }[] = list) {
    return ids.map((id) => items.find((item) => item.id === id) ?? { id, position: "" });
  }

  function applied(items: { id: string; position: string }[], changed: Map<string, string>) {
    return items
      .map((item) => ({ ...item, position: changed.get(item.id) ?? item.position }))
      .sort(byPosition)
      .map(({ id }) => id);
  }

  it.each([
    ["between two others", "plumber", ["milk", "plumber", "plants"]],
    ["to the start", "plumber", ["plumber", "milk", "plants"]],
    ["to the end", "milk", ["plants", "plumber", "milk"]],
  ])("gives only the item moved %s a new position", (_, moved, ids) => {
    const changed = positionsInOrder(inOrder(ids), moved);

    expect([...changed.keys()]).toEqual([moved]);
    expect(applied(list, changed)).toEqual(ids);
  });

  it("gives the items without a position one, where they are in the order", () => {
    const unplaced = [...list, { id: "bins", position: "" }];
    const ids = ["plumber", "milk", "plants", "bins"];

    const changed = positionsInOrder(inOrder(ids, unplaced), "plumber");

    expect([...changed.keys()]).toEqual(["plumber", "bins"]);
    expect(applied(unplaced, changed)).toEqual(ids);
  });

  it("moves on the items after it that its new position would leave tied or out of order", () => {
    const tied = [
      { id: "milk", position: "W" },
      { id: "plants", position: "W" },
      { id: "plumber", position: "W" },
    ];
    const ids = ["milk", "plumber", "plants"];

    const changed = positionsInOrder(inOrder(ids, tied), "plumber");

    expect([...changed.keys()]).toEqual(["plumber", "plants"]);
    expect(applied(tied, changed)).toEqual(ids);
  });
});
