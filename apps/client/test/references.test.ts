import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { itemPageId } from "@foyer/shared";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  type Sticker,
  StickerKind,
  StickerSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { describe, expect, it } from "vitest";
import { referencesOn, stickable } from "../src/page/references";

const home = "019a8f4e-5c00-7000-8000-0000000000a1";
const archived = "019a8f4e-5c00-7000-8000-0000000000a2";

function item(
  id: string,
  title: string,
  options: { kind?: ItemKind; spaceId?: string; parentId?: string; madeAt?: string } = {},
): Item {
  return create(ItemSchema, {
    id,
    title,
    kind: options.kind ?? ItemKind.TASK,
    spaceId: options.spaceId ?? home,
    parentId: options.parentId ?? "",
    createdAt: timestampFromMs(Date.parse(options.madeAt ?? "2026-11-20T10:00:00Z")),
  });
}

function sticker(id: string, pageId: string, itemId: string, placedAt = 0): Sticker {
  return create(StickerSchema, {
    id,
    pageId,
    itemId,
    kind: StickerKind.TASK,
    placedAt: timestampFromMs(placedAt),
  });
}

function byId<T extends { id: string }>(...rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

const ideas = item("ideas", "Gift ideas", { kind: ItemKind.NOTE });
const party = item("party", "Party", { madeAt: "2026-11-01T10:00:00Z" });
const cake = item("cake", "Bake a cake", { parentId: "ideas", madeAt: "2026-11-02T10:00:00Z" });
const scarf = item("scarf", "Buy a scarf", { madeAt: "2026-11-03T10:00:00Z" });
const dinner = item("dinner", "Birthday dinner", {
  kind: ItemKind.EVENT,
  madeAt: "2026-11-04T10:00:00Z",
});
const old = item("old", "Birthday last year", { spaceId: archived });
const notePage = itemPageId(ideas.id);

describe("referencesOn", () => {
  it("lists the stickers of items the member sees on a page, in the order they stack", () => {
    const stickers = [
      sticker("s1", notePage, scarf.id, 20),
      sticker("s2", notePage, party.id, 10),
      sticker("s3", itemPageId(party.id), dinner.id),
    ];

    const references = referencesOn(notePage, stickers, byId(ideas, party, scarf, dinner));

    expect(references.map(({ sticker, item }) => [sticker.id, item.title])).toEqual([
      ["s2", "Party"],
      ["s1", "Buy a scarf"],
    ]);
  });

  it("leaves out stickers of items the member can't see", () => {
    const stickers = [sticker("s1", notePage, "someone-elses"), sticker("s2", notePage, party.id)];

    expect(referencesOn(notePage, stickers, byId(party)).map(({ item }) => item.id)).toEqual([
      party.id,
    ]);
  });

  it("leaves out the items under the page's item on its first page, but not on another page", () => {
    const added = "019a8f4e-5c00-7000-8000-0000000000d1";
    const stickers = [sticker("s1", notePage, cake.id), sticker("s2", added, cake.id)];
    const items = byId(ideas, cake);

    expect(referencesOn(notePage, stickers, items)).toEqual([]);
    expect(referencesOn(added, stickers, items).map(({ sticker }) => sticker.id)).toEqual(["s2"]);
  });
});

describe("stickable", () => {
  const known = {
    items: byId(ideas, party, cake, scarf, dinner, old),
    stickers: byId(sticker("s1", notePage, scarf.id)),
    spaces: [{ id: home }],
  };
  const page = { pageId: notePage, itemId: ideas.id };

  it("finds tasks, events and notes whose titles hold the search, ignoring case, newest first", () => {
    const found = stickable("BIRTHDAY", { pageId: itemPageId(party.id), itemId: party.id }, known);

    expect(found.map(({ title }) => title)).toEqual(["Birthday dinner"]);
    expect(stickable("a", page, known).map(({ title }) => title)).toEqual([
      "Birthday dinner",
      "Bake a cake",
      "Party",
    ]);
  });

  it("finds an untitled note by the day it's named by", () => {
    const untitled = item("untitled", "", { kind: ItemKind.NOTE, madeAt: "2026-12-10T12:00:00Z" });
    const items = byId(party, untitled);

    const found = stickable(
      "december",
      { pageId: itemPageId(party.id), itemId: party.id },
      {
        ...known,
        items,
      },
    );

    expect(found.map(({ id }) => id)).toEqual([untitled.id]);
  });

  it("leaves out the page's own item, the items already on the page and those in other spaces", () => {
    const found = stickable("a", page, known).map(({ id }) => id);

    expect(found).not.toContain(ideas.id);
    expect(found).not.toContain(scarf.id);
    expect(found).not.toContain(old.id);
  });

  it("finds nothing until something is searched for, and at most the limit", () => {
    expect(stickable("  ", page, known)).toEqual([]);
    expect(stickable("a", page, known, 2)).toHaveLength(2);
  });
});
