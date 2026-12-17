import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { itemPageId } from "@foyer/shared";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type Sticker,
  StickerKind,
  StickerSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { describe, expect, it } from "vitest";
import { type StickingOn, stickChoices } from "../src/page/sticking";

const inbox = create(SpaceSchema, { id: "space-inbox", kind: SpaceKind.INBOX, name: "" });
const garden = create(SpaceSchema, { id: "space-garden", kind: SpaceKind.SHARED, name: "Garden" });
const home = create(SpaceSchema, { id: "space-home", kind: SpaceKind.SHARED, name: "Home" });

let minute = 0;

function item(title: string, spaceId: string, kind = ItemKind.TASK): Item {
  minute += 1;
  return create(ItemSchema, {
    id: `item-${title}`,
    kind,
    spaceId,
    title,
    createdAt: timestampFromMs(Date.parse("2026-12-01T09:00:00Z") + minute * 60_000),
  });
}

const notes = item("Spring planting", garden.id, ItemKind.NOTE);
const bulbs = item("Order bulbs for spring", garden.id);
const bed = item("Build the raised bed", garden.id);
const compost = item("Buy compost", garden.id);
const lid = item("Compost bin lid", home.id);
const hidden = item("Compost secret", "space-not-seen");
const page = itemPageId(notes.id);

function on(more: Partial<StickingOn> = {}): StickingOn {
  const items = [notes, bulbs, bed, compost, lid, hidden];
  return {
    pageId: page,
    pageItemId: notes.id,
    spaceId: garden.id,
    items: new Map(items.map((each) => [each.id, each])),
    stickers: new Map(),
    spaces: [inbox, garden, home],
    events: false,
    ...more,
  };
}

function shown(sections: ReturnType<typeof stickChoices>) {
  return sections.map(({ heading, choices }) => [
    heading,
    choices.map((choice) =>
      choice.kind === "item"
        ? `${choice.item.title}${choice.space ? ` · ${choice.space.name}` : ""}`
        : `New ${choice.makes} “${choice.title}”`,
    ),
  ]);
}

describe("what a blank sticker offers", () => {
  it("offers the space's newest items before anything is typed, but not the page's own", () => {
    expect(shown(stickChoices("", on()))).toEqual([
      ["Garden", ["Buy compost", "Build the raised bed", "Order bulbs for spring"]],
    ]);
  });

  it("offers the items whose names hold the words, the space's first, then a new task", () => {
    expect(shown(stickChoices(" COMP ", on()))).toEqual([
      ["Garden", ["Buy compost"]],
      ["Other spaces", ["Compost bin lid · Home"]],
      ["Make it in Garden", ["New task “COMP”"]],
    ]);
  });

  it("offers a new task, note or event when nothing fits, an event only where the space takes them", () => {
    expect(shown(stickChoices("Seed swap", on()))).toEqual([
      ["Make it in Garden", ["New task “Seed swap”", "New note “Seed swap”"]],
    ]);
    expect(shown(stickChoices("Seed swap", on({ events: true })))).toEqual([
      [
        "Make it in Garden",
        ["New task “Seed swap”", "New note “Seed swap”", "New event “Seed swap”"],
      ],
    ]);
  });

  it("puts what it makes first for a line typed as a task", () => {
    expect(shown(stickChoices("compost", on(), true))).toEqual([
      ["Make it in Garden", ["New task “compost”", "New note “compost”"]],
      ["Garden", ["Buy compost"]],
      ["Other spaces", ["Compost bin lid · Home"]],
    ]);
  });

  it("leaves out what's already stuck on the page", () => {
    const stuck: Sticker = create(StickerSchema, {
      id: "sticker-compost",
      pageId: page,
      itemId: compost.id,
      kind: StickerKind.TASK,
    });
    expect(shown(stickChoices("compost", on({ stickers: new Map([[stuck.id, stuck]]) })))).toEqual([
      ["Other spaces", ["Compost bin lid · Home"]],
      ["Make it in Garden", ["New task “compost”"]],
    ]);
  });

  it("names the Inbox as Inbox", () => {
    const jot = item("Jot", inbox.id);
    const items = new Map([[jot.id, jot]]);
    expect(shown(stickChoices("", on({ spaceId: inbox.id, items })))).toEqual([["Inbox", ["Jot"]]]);
  });
});
