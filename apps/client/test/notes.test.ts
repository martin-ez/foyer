import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { a4Portrait, itemPageId } from "@foyer/shared";
import { ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind, PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { describe, expect, it } from "vitest";
import {
  newNoteTitle,
  notebookPages,
  notesInOrder,
  pagesOfNote,
  recentNotes,
} from "../src/notebook/notes";

function item(id: string, kind: ItemKind, writtenAt: string) {
  return create(ItemSchema, {
    id,
    kind,
    title: id,
    createdAt: timestampFromMs(Date.parse(writtenAt)),
  });
}

describe("recentNotes", () => {
  it("lists the notes written most recently, newest first, up to the count", () => {
    const items = [
      item("Recipes", ItemKind.NOTE, "2026-11-01T10:00:00Z"),
      item("Packing list", ItemKind.NOTE, "2026-11-20T10:00:00Z"),
      item("Buy milk", ItemKind.TASK, "2026-11-25T10:00:00Z"),
      item("Dentist", ItemKind.EVENT, "2026-11-24T10:00:00Z"),
      item("Gift ideas", ItemKind.NOTE, "2026-11-10T10:00:00Z"),
    ];

    expect(recentNotes(items, 2).map(({ title }) => title)).toEqual(["Packing list", "Gift ideas"]);
  });

  it("lists notes written at the same moment by id, newest first", () => {
    const items = [
      item("019a8f4e-0001", ItemKind.NOTE, "2026-11-20T10:00:00Z"),
      item("019a8f4e-0002", ItemKind.NOTE, "2026-11-20T10:00:00Z"),
    ];

    expect(recentNotes(items, 5).map(({ id }) => id)).toEqual(["019a8f4e-0002", "019a8f4e-0001"]);
  });
});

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

  it("flips through every page of the notes in the spaces given, oldest note first", () => {
    expect(notebookPages(known, new Set([inbox, garden]))).toEqual([
      { noteId: recipes.id, pageId: itemPageId(recipes.id), number: 1 },
      { noteId: recipes.id, pageId: added.id, number: 2 },
      { noteId: ideas.id, pageId: itemPageId(ideas.id), number: 1 },
    ]);
  });

  it("leaves out the notes of the spaces not given", () => {
    expect(notebookPages(known, new Set([garden])).map(({ noteId }) => noteId)).toEqual([ideas.id]);
  });
});

describe("newNoteTitle", () => {
  it("names a new note by the day it was made, in the device's language", () => {
    expect(newNoteTitle("2026-11-29", "en-GB")).toBe("Note, 29 November 2026");
    expect(newNoteTitle("2026-11-29", "en-US")).toBe("Note, November 29, 2026");
  });
});
