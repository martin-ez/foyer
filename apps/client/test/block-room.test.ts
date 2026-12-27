import type { TextStyle } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type InBlock, shownInBlock } from "../src/calendar/block-room";
import { leastName } from "../src/design/tokens";

const letter = 11;
const line = 20;
const between = 6;
const set: TextStyle = { fontFamily: "Gabarito", fontSize: 20, lineHeight: line, fontWeight: 500 };

const roomFor = (letters: number) => letters * letter + 1;

const long = "Order the goose at the market";
const tall: InBlock = {
  name: long,
  hours: "9:00",
  set: { name: set, hours: set },
  tall: 2 * line + 8,
  above: 4,
  isShort: false,
  between,
  mark: 0,
  most: Number.POSITIVE_INFINITY,
};
const short: InBlock = { ...tall, name: "Goose", tall: line + 4, above: 2, isShort: true };

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
  return () => vi.unstubAllGlobals();
});

describe("a block of the calendar", () => {
  const shows = (block: Partial<InBlock>, letters = 13) =>
    shownInBlock({ ...tall, ...block }, roomFor(letters));

  it("shows its name and its hours while there's room", () => {
    const all = { size: 20, lower: 0, above: 4, hasHours: true };
    expect(shows({ name: "Goose" })).toMatchObject({ ...all, name: "Goose" });
    expect(shows({ tall: 4 * line + 8 })).toMatchObject({ ...all, name: long });
  });

  it("cuts a name to the lines that fit whole, and leaves its hours out", () => {
    const cut = { name: "Order the goose at the…", hasHours: false };
    expect(shows({})).toMatchObject({ ...cut, most: 2 });
    expect(shows({ tall: 3 * line + 6 })).toMatchObject({ ...cut, most: 2 });
  });

  it("leaves only its hours out when just they have no room", () => {
    expect(shows({ tall: 3 * line + 8 })).toMatchObject({ name: long, hasHours: false });
  });

  it("always shows a line of its name", () => {
    expect(shows({ tall: 10 })).toMatchObject({ name: "Order the…", most: 1 });
  });

  it("takes no more lines than its name may", () => {
    expect(shows({ tall: 200, most: 1 })).toMatchObject({ name: "Order the…", hasHours: true });
  });

  it("grows with a name someone types, which is never cut", () => {
    const typed = { tall: null, name: "Kindergarten at the market" };
    expect(shows(typed, 6)).toMatchObject({ name: typed.name, most: null, hasHours: true });
  });
});

describe("a short block of the calendar", () => {
  const shows = (block: Partial<InBlock>, room = roomFor(6)) =>
    shownInBlock({ ...short, ...block }, room);

  it("shows its hours beside its name, or below it, or not at all", () => {
    expect(shows({}, roomFor(5 + 4) + between)).toMatchObject({ hasHours: true, above: 2 });
    expect(shows({ tall: 2 * line + 4 })).toMatchObject({ hasHours: true, above: 2 });
    expect(shows({})).toMatchObject({ name: "Goose", hasHours: false, above: 2 });
  });

  it("brings a second line closer to its edges when it fits whole there", () => {
    const two = { tall: 2 * line + 1 };
    expect(shows(two)).toMatchObject({ hasHours: true, above: 1 });
    expect(shows({ ...two, name: long }, roomFor(15))).toMatchObject({ name: long, above: 1 });
  });

  it("counts a line that lacks only the space under its letters", () => {
    const two = { name: "Order the goose", tall: 2 * line - 1 };
    expect(shows(two, roomFor(9))).toMatchObject({ name: two.name, above: 0 });
    expect(shows({ ...two, tall: 2 * line - 2 }, roomFor(9)).name).toBe("Order…");
  });

  it("keeps its hours below the mark in front of its name", () => {
    const marked = { tall: 2 * line + 4, mark: line + 4 };
    expect(shows(marked)).toMatchObject({ hasHours: true, above: 0 });
    expect(shows({ ...marked, mark: line + 8 }).hasHours).toBe(false);
  });
});

describe("a block with a word wider than it", () => {
  it("has room for more lines of the smaller letters it takes", () => {
    const name = "Kindergarten trip to the farm";
    const block = { ...tall, name, tall: 2 * line + 16 };
    const { size, lower, most, ...shown } = shownInBlock(block, roomFor(9));
    expect(size).toBeLessThan(20);
    expect(lower).toBe((line - size) / 2);
    expect(most).toBe(3);
    expect(shown.name).toBe(name);
  });

  it("shows only dots where not even a letter fits", () => {
    expect(shownInBlock({ ...tall, name: "Goose" }, 1).name).toBe("…");
  });

  it("cuts the word, and then the lines", () => {
    const name = "Kindergartenanmeldungen besprechen mit der Lehrerin und den Eltern";
    const shown = shownInBlock({ ...tall, tall: line + 8, name }, roomFor(5));
    expect(shown.size).toBe(leastName);
    expect(shown.name).toMatch(/^Kind\p{L}*…$/u);
  });
});
