import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, itemPageId } from "@foyer/shared";
import { ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Page, PageKind, PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { afterEach, describe, expect, it } from "vitest";
import {
  describeNotebook,
  guidesBefore,
  headOf,
  notebookPages,
  notesInOrder,
  pageChangedToday,
  pagesOfNote,
  spokenNote,
  titleOf,
  untitledNoteTitle,
  whereNoteLives,
} from "../src/notebook/notes";

function item(id: string, kind: ItemKind, writtenAt: string) {
  return create(ItemSchema, {
    id,
    kind,
    title: id,
    createdAt: timestampFromMs(Date.parse(writtenAt)),
  });
}

const inbox = "019a8f4e-5c00-7000-8000-0000000000a1";
const garden = "019a8f4e-5c00-7000-8000-0000000000a2";

function note(id: string, spaceId: string, writtenAt: string) {
  return { ...item(id, ItemKind.NOTE, writtenAt), spaceId };
}

function page(id: string, itemId: string) {
  return create(PageSchema, { id, kind: PageKind.ITEM, itemId, ...a4Portrait });
}

describe("notesInOrder", () => {
  it("lists the notes in the order they were made, those made at once by id, leaving out the rest", () => {
    const items = [
      item("019a8f4e-0003-7000-8000-000000000003", ItemKind.NOTE, "2026-11-20T10:00:00Z"),
      item("019a8f4e-0002-7000-8000-000000000002", ItemKind.NOTE, "2026-11-20T10:00:00Z"),
      item("019a8f4e-0004-7000-8000-000000000004", ItemKind.TASK, "2026-11-01T10:00:00Z"),
      item("019a8f4e-0001-7000-8000-000000000001", ItemKind.NOTE, "2026-11-25T10:00:00Z"),
    ];

    expect(notesInOrder(items).map(({ id }) => id)).toEqual([
      "019a8f4e-0002-7000-8000-000000000002",
      "019a8f4e-0003-7000-8000-000000000003",
      "019a8f4e-0001-7000-8000-000000000001",
    ]);
  });
});

describe("pagesOfNote", () => {
  it("gives a note its first page, then the pages added to it in the order they were added", () => {
    const noteId = "019a8f4e-0001-7000-8000-000000000001";
    const pages = [
      page("019a8f4e-0300-7000-8000-000000000000", noteId),
      page(itemPageId(noteId), noteId),
      page("019a8f4e-0200-7000-8000-000000000000", noteId),
      page("019a8f4e-0100-7000-8000-000000000000", "019a8f4e-0002-7000-8000-000000000002"),
    ];

    expect(pagesOfNote(noteId, pages)).toEqual([
      { noteId, pageId: itemPageId(noteId), number: 1 },
      { noteId, pageId: "019a8f4e-0200-7000-8000-000000000000", number: 2 },
      { noteId, pageId: "019a8f4e-0300-7000-8000-000000000000", number: 3 },
    ]);
  });

  it("counts a note's first page before anything has been put on it", () => {
    const noteId = "019a8f4e-0001-7000-8000-000000000001";

    expect(pagesOfNote(noteId, [])).toEqual([{ noteId, pageId: itemPageId(noteId), number: 1 }]);
  });
});

describe("notebookPages", () => {
  const recipes = note("019a8f4e-0001-7000-8000-000000000001", inbox, "2026-11-01T10:00:00Z");
  const ideas = note("019a8f4e-0002-7000-8000-000000000002", garden, "2026-11-10T10:00:00Z");
  const added = page("019a8f4e-0300-7000-8000-000000000000", recipes.id);
  const known = {
    items: new Map(
      [ideas, item("Buy milk", ItemKind.TASK, "2026-11-05T10:00:00Z"), recipes].map((each) => [
        each.id,
        each,
      ]),
    ),
    pages: new Map([[added.id, added]]),
  };

  it("flips through every page of a space's notes, oldest note first, leaving out other spaces'", () => {
    const older = note("019a8f4e-0003-7000-8000-000000000003", inbox, "2026-10-01T10:00:00Z");
    const withOlder = { ...known, items: new Map([...known.items, [older.id, older]]) };

    expect(notebookPages(withOlder, inbox)).toEqual([
      { noteId: older.id, pageId: itemPageId(older.id), number: 1 },
      { noteId: recipes.id, pageId: itemPageId(recipes.id), number: 1 },
      { noteId: recipes.id, pageId: added.id, number: 2 },
    ]);
    expect(notebookPages(known, garden).map(({ noteId }) => noteId)).toEqual([ideas.id]);
  });
});

describe("guidesBefore", () => {
  const noteId = "019a8f4e-0001-7000-8000-000000000001";
  const ids = [
    itemPageId(noteId),
    "019a8f4e-0100-7000-8000-000000000000",
    "019a8f4e-0200-7000-8000-000000000000",
  ];
  const pages = ids.map((pageId, index) => ({ noteId, pageId, number: index + 1 }));
  const made = (guides: (string | null)[]) =>
    new Map(
      ids.flatMap((id, index) => {
        const chosen = guides[index];
        return chosen == null ? [] : [[id, { ...page(id, noteId), guides: chosen }] as const];
      }),
    );

  it("gives the guides of the page before", () => {
    expect(guidesBefore(pages, 2, made(["dots", "grid", null]))).toBe("grid");
    expect(guidesBefore(pages, 3, made(["dots", "grid", "lines"]))).toBe("lines");
  });

  it("skips pages not made yet, back to the nearest made one", () => {
    expect(guidesBefore(pages, 3, made(["lines", null, null]))).toBe("lines");
  });

  it("gives blank at the notebook's start, with no made page before, or with unknown guides", () => {
    expect(guidesBefore(pages, 0, made(["grid", "grid", "grid"]))).toBe("blank");
    expect(guidesBefore(pages, 2, made([null, null, "grid"]))).toBe("blank");
    expect(guidesBefore(pages, 1, made(["wavy", null, null]))).toBe("blank");
  });
});

describe("pageChangedToday", () => {
  const noteId = "019a8f4e-0001-7000-8000-000000000001";
  const first = itemPageId(noteId);
  const second = "019a8f4e-0300-7000-8000-000000000000";
  const third = "019a8f4e-0400-7000-8000-000000000000";
  const pages = pagesOfNote(noteId, [page(second, noteId), page(third, noteId)]);

  function changed(at: Record<string, string>): Map<string, Page> {
    return new Map(
      Object.entries(at).map(([id, when]) => [
        id,
        { ...page(id, noteId), changedAt: timestampFromMs(Date.parse(when)) },
      ]),
    );
  }

  it("finds the page changed last on the device's day", () => {
    const made = changed({
      [first]: "2026-12-02T08:00:00",
      [second]: "2026-12-02T18:30:00",
      [third]: "2026-12-01T21:00:00",
    });

    expect(pageChangedToday(pages, made, "2026-12-02")?.pageId).toBe(second);
  });

  it("finds none when nobody changed a page that day, or a page has nothing on it", () => {
    const made = changed({ [first]: "2026-12-01T23:59:00" });
    made.set(second, page(second, noteId));

    expect(pageChangedToday(pages, made, "2026-12-02")).toBeNull();
  });

  it("takes the later page when two changed at the same moment", () => {
    const made = changed({ [first]: "2026-12-02T09:00:00", [third]: "2026-12-02T09:00:00" });

    expect(pageChangedToday(pages, made, "2026-12-02")?.pageId).toBe(third);
  });
});

describe("untitledNoteTitle", () => {
  it("names an untitled note by the day it was made, in the device's language", () => {
    expect(untitledNoteTitle("2026-11-29", "en-GB")).toBe("Note, 29 November 2026");
    expect(untitledNoteTitle("2026-11-29", "en-US")).toBe("Note, November 29, 2026");
  });
});

describe("titleOf", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });
  const untitled = {
    ...note("019a8f4e-5c00-7000-8000-0000000000f1", garden, "2026-11-29T23:30:00Z"),
  };
  untitled.title = "";

  it("names an item by its title", () => {
    const task = item(
      "019a8f4e-5c00-7000-8000-0000000000f2",
      ItemKind.TASK,
      "2026-11-29T09:00:00Z",
    );
    expect(titleOf({ ...task, title: "Buy milk" })).toBe("Buy milk");
    expect(titleOf({ ...untitled, title: "Gift ideas" })).toBe("Gift ideas");
  });

  it("names an untitled note by the day it was made, on the device's own clock", () => {
    process.env.TZ = "Europe/London";
    expect(titleOf(untitled, "en-GB")).toBe("Note, 29 November 2026");
    process.env.TZ = "Pacific/Auckland";
    expect(titleOf(untitled, "en-GB")).toBe("Note, 30 November 2026");
  });

  it("names an untitled note with no time it was made a note", () => {
    expect(titleOf({ ...untitled, createdAt: undefined })).toBe("Note");
  });
});

describe("whereNoteLives", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });
  const seeds = note("019a8f4e-5c00-7000-8000-0000000000f1", garden, "2026-11-29T23:30:00Z");

  it("says the note's space and the day it was made, on the device's own clock and language", () => {
    process.env.TZ = "Europe/London";
    expect(whereNoteLives("Garden", seeds, "2026-12-10", "en-GB")).toBe("Garden · Sun 29 Nov");
    process.env.TZ = "Pacific/Auckland";
    expect(whereNoteLives("Garden", seeds, "2026-12-10", "en-US")).toBe("Garden · Mon, Nov 30");
  });

  it("says today for a note not made yet", () => {
    expect(whereNoteLives("Inbox", undefined, "2026-12-10", "en-GB")).toBe("Inbox · Thu 10 Dec");
  });
});

describe("spokenNote", () => {
  it("says a titled note is a note, and an untitled one by its name, which already says so", () => {
    const untitled = {
      ...note("019a8f4e-5c00-7000-8000-0000000000f1", garden, "2026-11-29T12:00:00Z"),
      title: "",
    };
    expect(spokenNote({ ...untitled, title: "Gift ideas" })).toBe("Note: Gift ideas");
    expect(spokenNote(untitled, "en-GB")).toBe("Note, 29 November 2026");
  });
});

describe("headOf", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });
  const seeds = { ...note("019a8f4e-5c00-7000-8000-0000000000f1", garden, "2026-11-29T23:30:00Z") };
  const first = { noteId: seeds.id, pageId: itemPageId(seeds.id), number: 1 };
  const today = "2026-12-02";

  it("heads a note's first page with its title and the day it was made, on the device's own clock", () => {
    process.env.TZ = "Europe/London";
    expect(headOf(first, seeds, false, today, "en-GB")).toEqual({
      title: seeds.title,
      day: "29 November 2026",
    });
    process.env.TZ = "Pacific/Auckland";
    expect(headOf(first, seeds, false, today, "en-GB")?.day).toBe("30 November 2026");
  });

  it("heads a fresh page with today only, and its weekday, since its note has no title yet", () => {
    expect(headOf(first, undefined, true, today, "en-GB")).toEqual({
      day: "Wednesday 2 December 2026",
    });
  });

  it("heads an untitled note's first page with the day it was made, as it's named", () => {
    process.env.TZ = "Europe/London";
    expect(headOf(first, { ...seeds, title: "" }, false, today, "en-GB")).toEqual({
      title: "Note, 29 November 2026",
      day: "29 November 2026",
    });
  });

  it("heads a note with no time it was made with its title alone", () => {
    const undated = { ...seeds, createdAt: undefined };
    expect(headOf(first, undated, false, today, "en-GB")).toEqual({ title: seeds.title });
  });

  it("heads none of the pages added to a note", () => {
    const added = { noteId: seeds.id, pageId: "019a8f4e-5c00-7000-8000-0000000000f2", number: 2 };
    expect(headOf(added, seeds, false, today, "en-GB")).toBeNull();
  });

  it("heads nothing for a note this device doesn't know", () => {
    expect(headOf(first, undefined, false, today, "en-GB")).toBeNull();
  });
});

describe("describeNotebook", () => {
  it("says how many notes a notebook holds, then the one whose page changed today", () => {
    expect(describeNotebook({ notes: 12, changedToday: "Spring planting" })).toBe(
      "12 notes · Spring planting",
    );
    expect(describeNotebook({ notes: 1, changedToday: null })).toBe("1 note");
    expect(describeNotebook({ notes: 0, changedToday: null })).toBe("No notes yet");
  });
});
