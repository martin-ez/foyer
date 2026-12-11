import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, itemPageId, monthPageSize, weekPageSize } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Page, PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { describe, expect, it } from "vitest";
import { describePage, pageIdOf, sizeOf } from "../src/page/open-page";

const task = { id: "019a8f4e-5c00-7000-8000-0000000000c1", title: "Buy milk" } as Item;

function known(items: Item[] = []) {
  return { items: new Map(items.map((item) => [item.id, item])) };
}

describe("pageIdOf", () => {
  it("names a month's page by its month, and a week's by its Monday", () => {
    expect(pageIdOf({ kind: "month", month: "2026-11" })).toBe("month:2026-11");
    expect(pageIdOf({ kind: "week", monday: "2026-11-16" })).toBe("week:2026-11-16");
  });

  it("names a day's page by its date", () => {
    expect(pageIdOf({ kind: "day", date: "2026-11-17" })).toBe("day:2026-11-17");
  });

  it("names a task's body page by its task", () => {
    expect(pageIdOf({ kind: "item", itemId: task.id })).toBe(itemPageId(task.id));
  });

  it("names a page added to a note by its own id", () => {
    const pageId = "019a8f4e-5c00-7000-8000-0000000000d1";

    expect(pageIdOf({ kind: "item", itemId: task.id, pageId, number: 2 })).toBe(pageId);
  });
});

describe("sizeOf", () => {
  const day = { kind: "day", date: "2026-11-17" } as const;

  it("gives a page that hasn't been made the size of its kind", () => {
    expect(sizeOf({ kind: "month", month: "2026-11" }, new Map())).toEqual(
      monthPageSize("2026-11"),
    );
    expect(sizeOf({ kind: "week", monday: "2026-11-16" }, new Map())).toEqual(weekPageSize);
    expect(sizeOf(day, new Map())).toEqual(a4Portrait);
    expect(sizeOf({ kind: "item", itemId: task.id }, new Map())).toEqual(a4Portrait);
  });

  it("gives a page that has been made the size it was made with", () => {
    const made = { id: "day:2026-11-17", kind: PageKind.DAY, ...weekPageSize } as Page;

    expect(sizeOf(day, new Map([[made.id, made]]))).toEqual(weekPageSize);
  });
});

describe("describePage", () => {
  it("names a month's page by its month, and a week's by its first and last days", () => {
    expect(describePage({ kind: "month", month: "2026-11" }, known(), "en-US")).toBe(
      "November 2026",
    );
    expect(describePage({ kind: "week", monday: "2026-11-16" }, known(), "en-US")).toBe(
      "November 16, 2026 – November 22, 2026",
    );
  });

  it("names a day's page by its day", () => {
    expect(describePage({ kind: "day", date: "2026-11-17" }, known(), "en-US")).toBe(
      "Tuesday, November 17, 2026",
    );
  });

  it("names a task's body page by its task's title", () => {
    const page = { kind: "item", itemId: task.id } as const;

    expect(describePage(page, known([task]))).toBe("Buy milk");
    expect(describePage(page, known())).toBe("Task");
  });

  it("names a note's pages by its title and their place in it", () => {
    const note = { ...task, kind: ItemKind.NOTE, title: "Gift ideas" } as Item;
    const pageId = "019a8f4e-5c00-7000-8000-0000000000d1";

    expect(describePage({ kind: "item", itemId: note.id, number: 1 }, known([note]))).toBe(
      "Gift ideas, page 1",
    );
    expect(describePage({ kind: "item", itemId: note.id, pageId, number: 2 }, known([note]))).toBe(
      "Gift ideas, page 2",
    );
  });

  it("names an untitled note's pages by the day it was made", () => {
    const made = timestampFromMs(Date.parse("2026-12-07T12:00:00Z"));
    const note = { ...task, kind: ItemKind.NOTE, title: "", createdAt: made } as Item;

    expect(describePage({ kind: "item", itemId: note.id, number: 1 }, known([note]), "en-GB")).toBe(
      "Note, 7 December 2026, page 1",
    );
  });

  it("names a fresh page by the title its note will have, until the note is made", () => {
    const fresh = { kind: "item", itemId: task.id, number: 1, title: "Note, 7 December" } as const;

    expect(describePage(fresh, known())).toBe("Note, 7 December, page 1");
    expect(describePage(fresh, known([task]))).toBe("Buy milk, page 1");
  });
});
