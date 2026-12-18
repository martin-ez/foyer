import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, itemPageId } from "@foyer/shared";
import { ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind, PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eventsOfSpace, notesOfSpace } from "../src/tasks/notes-and-events";

const garden = "019a8f4e-5c00-7000-8000-0000000000a1";
const home = "019a8f4e-5c00-7000-8000-0000000000a2";
const zone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "America/Santo_Domingo";
});

afterEach(() => {
  process.env.TZ = zone;
});

function note(id: string, madeAt: string, more: { spaceId?: string; parentId?: string } = {}) {
  return create(ItemSchema, {
    id,
    kind: ItemKind.NOTE,
    spaceId: more.spaceId ?? garden,
    parentId: more.parentId ?? "",
    title: id,
    createdAt: timestampFromMs(Date.parse(madeAt)),
  });
}

function page(id: string, itemId: string, changedAt: string) {
  return create(PageSchema, {
    id,
    kind: PageKind.ITEM,
    itemId,
    ...a4Portrait,
    changedAt: timestampFromMs(Date.parse(changedAt)),
  });
}

function event(
  id: string,
  time: { on?: [string, string]; at?: [string, string] },
  more: { spaceId?: string; seriesId?: string; parentId?: string } = {},
) {
  return create(ItemSchema, {
    id,
    kind: ItemKind.EVENT,
    spaceId: more.spaceId ?? garden,
    seriesId: more.seriesId ?? "",
    parentId: more.parentId ?? "",
    title: id,
    startsOn: time.on?.[0] ?? "",
    endsOn: time.on?.[1] ?? "",
    ...(time.at
      ? {
          startsAt: timestampFromMs(Date.parse(time.at[0])),
          endsAt: timestampFromMs(Date.parse(time.at[1])),
        }
      : {}),
  });
}

describe("notesOfSpace", () => {
  it("lists every note of the space, at any depth, the one changed last first", () => {
    const items = [
      note("Seeds", "2026-12-01T10:00:00Z"),
      note("Bed plan", "2026-12-02T10:00:00Z", { parentId: "a task" }),
      note("Recipes", "2026-12-10T10:00:00Z", { spaceId: home }),
      create(ItemSchema, { id: "a task", kind: ItemKind.TASK, spaceId: garden, title: "Dig" }),
      note("Fresh", "2026-12-03T10:00:00Z"),
    ];
    const pages = [
      page(itemPageId("Seeds"), "Seeds", "2026-12-15T10:00:00Z"),
      page(itemPageId("Bed plan"), "Bed plan", "2026-12-04T10:00:00Z"),
      page("019a8f4e-5c00-7000-8000-00000000f001", "Bed plan", "2026-12-12T10:00:00Z"),
    ];

    expect(notesOfSpace(garden, items, pages).map(({ note }) => note.id)).toEqual([
      "Seeds",
      "Bed plan",
      "Fresh",
    ]);
  });

  it("counts each note's pages, its first page whether or not it's been written on", () => {
    const items = [note("Seeds", "2026-12-01T10:00:00Z"), note("Fresh", "2026-12-03T10:00:00Z")];
    const pages = [
      page("019a8f4e-5c00-7000-8000-00000000f001", "Seeds", "2026-12-15T10:00:00Z"),
      page("019a8f4e-5c00-7000-8000-00000000f002", "Seeds", "2026-12-16T10:00:00Z"),
    ];

    const listed = notesOfSpace(garden, items, pages);

    expect(listed.map(({ note, pages }) => [note.id, pages])).toEqual([
      ["Seeds", 3],
      ["Fresh", 1],
    ]);
    expect(listed[0]?.changedAt).toBe(Date.parse("2026-12-16T10:00:00Z"));
  });

  it("puts notes changed at the same moment in the order of their ids, the later first", () => {
    const items = [note("a", "2026-12-01T10:00:00Z"), note("b", "2026-12-01T10:00:00Z")];

    expect(notesOfSpace(garden, items, []).map(({ note }) => note.id)).toEqual(["b", "a"]);
  });
});

describe("eventsOfSpace", () => {
  const now = Date.parse("2026-12-18T12:00:00-04:00");

  it("lists the space's events that haven't ended, at any depth, the soonest first", () => {
    const items = [
      event("Market", { at: ["2026-12-19T09:00:00-04:00", "2026-12-19T11:00:00-04:00"] }),
      event("Lunch", { at: ["2026-12-18T11:30:00-04:00", "2026-12-18T13:00:00-04:00"] }),
      event("Breakfast", { at: ["2026-12-18T08:00:00-04:00", "2026-12-18T09:00:00-04:00"] }),
      event("Holiday", { on: ["2026-12-15", "2026-12-18"] }),
      event("Last week", { on: ["2026-12-10", "2026-12-11"] }),
      event("Trip", { on: ["2026-12-19", "2026-12-19"] }, { parentId: "Market" }),
      event("Dinner", { at: ["2026-12-18T19:00:00-04:00", "2026-12-18T21:00:00-04:00"] }),
      event("Elsewhere", { on: ["2026-12-20", "2026-12-20"] }, { spaceId: home }),
    ];

    expect(eventsOfSpace(garden, items, now).map(({ event }) => event.id)).toEqual([
      "Holiday",
      "Lunch",
      "Dinner",
      "Trip",
      "Market",
    ]);
  });

  it("shows a repeating series once, as its next occurrence, marked as repeating", () => {
    const series = "019a8f4e-5c00-7000-8000-00000000e001";
    const items = [
      event(
        "Yoga 3",
        { at: ["2026-12-25T07:00:00-04:00", "2026-12-25T08:00:00-04:00"] },
        { seriesId: series },
      ),
      event(
        "Yoga 1",
        { at: ["2026-12-11T07:00:00-04:00", "2026-12-11T08:00:00-04:00"] },
        { seriesId: series },
      ),
      event(
        "Yoga 2",
        { at: ["2026-12-21T07:00:00-04:00", "2026-12-21T08:00:00-04:00"] },
        { seriesId: series },
      ),
      event("Dentist", { at: ["2026-12-22T15:00:00-04:00", "2026-12-22T16:00:00-04:00"] }),
    ];

    expect(
      eventsOfSpace(garden, items, now).map(({ event, repeats }) => [event.id, repeats]),
    ).toEqual([
      ["Yoga 2", true],
      ["Dentist", false],
    ]);
  });

  it("puts all-day events before one starting at their midnight, and those starting together by title", () => {
    const items = [
      event("Night run", { at: ["2026-12-19T00:00:00-04:00", "2026-12-19T01:00:00-04:00"] }),
      event("Swap", { on: ["2026-12-19", "2026-12-19"] }),
      event("Fair", { on: ["2026-12-19", "2026-12-20"] }),
    ];

    expect(eventsOfSpace(garden, items, now).map(({ event }) => event.id)).toEqual([
      "Fair",
      "Swap",
      "Night run",
    ]);
  });

  it("drops an event once it has ended", () => {
    const items = [
      event("Lunch", { at: ["2026-12-18T11:00:00-04:00", "2026-12-18T12:00:00-04:00"] }),
    ];

    expect(eventsOfSpace(garden, items, now)).toEqual([]);
  });
});
