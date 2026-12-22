import { describe, expect, it } from "vitest";
import {
  type Entry,
  entriesGoingTo,
  entriesGoingUp,
  entriesOpening,
  entriesTo,
  entriesWithLayers,
  nextChange,
} from "../../src/documents/frame/browser-history";
import type { Trail } from "../../src/documents/frame/trail";

const today: Trail = [{ id: "today", way: "place" }];
const goose: Trail = [...today, { id: "goose", way: "row" }];
const tin: Trail = [...goose, { id: "tin", way: "row" }];
const inbox: Trail = [{ id: "inbox", way: "place" }];
const page = (trail: Trail, layers = 0): Entry => ({ trail, layers });

describe("nextChange", () => {
  it("asks for nothing when the browser is where it should be", () => {
    expect(nextChange([page(today)], [page(today)])).toBeNull();
  });

  it("adds an entry after the one the browser is at", () => {
    expect(nextChange([page(today)], [page(today), page(goose)])).toEqual({
      push: page(goose),
      at: 1,
    });
  });

  it("goes back over the entries that aren't wanted any more", () => {
    expect(nextChange([page(today), page(goose), page(tin)], [page(today)])).toEqual({ go: -2 });
  });

  it("puts one entry in place of another at the same place", () => {
    expect(nextChange([page(today), page(today, 1)], [page(today), page(inbox)])).toEqual({
      replace: page(inbox),
      at: 1,
    });
  });

  it("goes back to the first entry that's different before it changes it", () => {
    expect(nextChange([page(today), page(goose), page(tin)], [page(inbox)])).toEqual({ go: -2 });
  });
});

describe("entries", () => {
  it("open a page after those before, and drop what was open over them", () => {
    expect(entriesOpening([page(today), page(today, 1)], inbox)).toEqual([
      page(today),
      page(inbox),
    ]);
  });

  it("go to a page elsewhere through each page above it", () => {
    expect(entriesGoingTo([page(inbox), page(inbox, 1)], goose)).toEqual([
      page(inbox),
      page(today),
      page(goose),
    ]);
  });

  it("go up to the last entry that showed the page", () => {
    expect(entriesGoingUp([page(today), page(goose), page(tin)], today)).toEqual([page(today)]);
  });

  it("put the page in place of the one left when no entry showed it", () => {
    expect(entriesGoingUp([page(inbox), page(tin)], goose)).toEqual([page(inbox), page(goose)]);
  });

  it("have one more for each thing open over the page", () => {
    expect(entriesWithLayers([page(today), page(today, 1)], 2)).toEqual([
      page(today),
      page(today, 1),
      page(today, 2),
    ]);
  });

  it("lead to a page through each page above it", () => {
    expect(entriesTo(tin)).toEqual([page(today), page(goose), page(tin)]);
  });
});
