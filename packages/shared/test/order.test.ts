import {
  byPosition,
  isPosition,
  orderBetween,
  positionAtEnd,
  positionsInOrder,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";
import { positionLimit } from "../src/order";

describe("isPosition", () => {
  it("takes digits and letters that don't end in 0, up to the longest", () => {
    for (const position of ["1", "a0Z", "z".repeat(positionLimit)]) {
      expect(isPosition(position)).toBe(true);
    }
  });

  it("refuses anything else", () => {
    for (const position of ["", "a0", "a-b", "é", "z".repeat(positionLimit + 1)]) {
      expect(isPosition(position)).toBe(false);
    }
  });
});

describe("orderBetween", () => {
  it("makes an order between two others, or before or after one", () => {
    const first = orderBetween(null, null);
    const after = orderBetween(first, null);
    const before = orderBetween(null, first);
    const between = orderBetween(first, after);
    expect([before < first, first < between, between < after]).toEqual([true, true, true]);
  });

  it("always fits another order between two that sort next to each other", () => {
    let low = orderBetween(null, null);
    const high = orderBetween(low, null);
    for (let times = 0; times < 200; times += 1) {
      const next = orderBetween(low, high);
      expect(low < next && next < high).toBe(true);
      expect(isPosition(next)).toBe(true);
      low = next;
    }
  });

  it("keeps orders short when things are added at the end or the start, one after another", () => {
    let last = orderBetween(null, null);
    let first = last;
    for (let times = 0; times < 300; times += 1) {
      const next = orderBetween(last, null);
      const previous = orderBetween(null, first);
      expect(last < next && previous < first).toBe(true);
      last = next;
      first = previous;
    }
    expect(last.length).toBeLessThan(15);
    expect(first.length).toBeLessThan(15);
  });

  it("refuses orders that don't sort one before the other", () => {
    expect(() => orderBetween("V", "V")).toThrow();
    expect(() => orderBetween("b", "a")).toThrow();
    expect(() => orderBetween("a0", null)).toThrow();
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
