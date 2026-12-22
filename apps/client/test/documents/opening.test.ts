import { describe, expect, it } from "vitest";
import { entriesTo } from "../../src/documents/frame/browser-history";
import { entriesAtOpening, leftLongAgo } from "../../src/documents/frame/opening";
import type { Trail } from "../../src/documents/frame/trail";

const minutes = 60_000;
const now = Date.UTC(2026, 11, 21, 12);
const today: Trail = [{ id: "today", way: "place" }];
const xmas: Trail = [{ id: "xmas", way: "place" }];
const goose: Trail = [...xmas, { id: "goose", way: "row" }];
const gooseFromToday: Trail = [...today, { id: "goose", way: "row" }];

function opening(asked: Partial<Parameters<typeof entriesAtOpening>[0]>) {
  return entriesAtOpening({
    asked: null,
    tab: null,
    last: null,
    now,
    today,
    wayTo: (id) => [today, xmas, goose].find((trail) => trail.at(-1)?.id === id) ?? null,
    ...asked,
  });
}

describe("entriesAtOpening", () => {
  it("opens on Today the first time", () => {
    expect(opening({})).toEqual(entriesTo(today));
  });

  it("opens where someone left it within the hour, by the way they came", () => {
    expect(opening({ last: { trail: gooseFromToday, at: now - 59 * minutes } })).toEqual(
      entriesTo(gooseFromToday),
    );
  });

  it("opens on Today after an hour", () => {
    expect(opening({ last: { trail: goose, at: now - 61 * minutes } })).toEqual(entriesTo(today));
  });

  it("opens the page an address names on the way to where it lives", () => {
    expect(opening({ asked: "goose", last: { trail: today, at: now } })).toEqual(entriesTo(goose));
  });

  it("opens on Today when the address names a page there isn't", () => {
    expect(opening({ asked: "gone" })).toEqual(entriesTo(today));
  });

  it("opens on Today when the page someone left is gone", () => {
    const gone: Trail = [...today, { id: "gone", way: "row" }];
    expect(opening({ last: { trail: gone, at: now } })).toEqual(entriesTo(today));
  });

  it("keeps a reloaded tab's history within the hour", () => {
    const tab = [...entriesTo(today), ...entriesTo(goose)];
    expect(opening({ asked: "goose", tab, last: { trail: goose, at: now - minutes } })).toEqual(
      tab,
    );
  });

  it("opens a tab that's come back after an hour on Today, whatever its address says", () => {
    const tab = entriesTo(goose);
    const last = { trail: goose, at: now - 61 * minutes };
    expect(opening({ asked: "goose", tab, last })).toEqual(entriesTo(today));
  });
});

describe("leftLongAgo", () => {
  it("counts a time far in the future as long ago, as when the clock was wrong", () => {
    expect(leftLongAgo({ trail: today, at: now + 120 * minutes }, now)).toBe(true);
  });
});
