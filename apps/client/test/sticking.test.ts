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
import {
  dayStickChoices,
  type StickingOn,
  type StickingOnDay,
  stickChoices,
  withImage,
} from "../src/page/sticking";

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
        : choice.kind === "image"
          ? "An image"
          : `New ${choice.makes} “${choice.title}”`,
    ),
  ]);
}

function asked(sections: ReturnType<typeof stickChoices>) {
  return sections.flatMap(({ choices }) =>
    choices.flatMap((choice) => (choice.kind === "make" ? [choice.asksTime] : [])),
  );
}

describe("what a blank sticker offers", () => {
  it("ends with an image under a line, whatever else it offers", () => {
    expect(shown(withImage(stickChoices("", on())))).toEqual([
      ["Garden", ["Buy compost", "Build the raised bed", "Order bulbs for spring"]],
      [null, ["An image"]],
    ]);
    expect(shown(withImage(stickChoices("zzz", on())))).toEqual([
      ["Make it in Garden", ["New task “zzz”", "New note “zzz”"]],
      [null, ["An image"]],
    ]);
  });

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

  it("asks when a new event happens before making it, but not a new task or note", () => {
    expect(asked(stickChoices("Seed swap", on({ events: true })))).toEqual([false, false, true]);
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

describe("what a blank sticker offers on a day's page", () => {
  const calendar = create(SpaceSchema, {
    id: "space-family",
    kind: SpaceKind.SHARED,
    name: "Family",
  });

  function onDay(more: Partial<StickingOnDay> = {}): StickingOnDay {
    return {
      undated: [bulbs, bed, compost, lid],
      spaces: [inbox, garden, home, calendar],
      taskSpace: garden,
      eventSpace: garden,
      ...more,
    };
  }

  it("offers the newest open tasks without a date before anything is typed, with their spaces", () => {
    expect(shown(dayStickChoices("", onDay()))).toEqual([
      [
        "Without a date",
        ["Compost bin lid · Home", "Buy compost · Garden", "Build the raised bed · Garden"],
      ],
    ]);
  });

  it("offers the tasks whose names hold the words, then a new task in the space last picked", () => {
    expect(shown(dayStickChoices(" COMP ", onDay()))).toEqual([
      ["Without a date", ["Compost bin lid · Home", "Buy compost · Garden"]],
      ["Make it in Garden", ["New task “COMP”"]],
    ]);
  });

  it("offers a new task or event when nothing fits, which take the time tapped", () => {
    const sections = dayStickChoices("Dentist", onDay());
    expect(shown(sections)).toEqual([
      ["Make it in Garden", ["New task “Dentist”", "New event “Dentist”"]],
    ]);
    expect(asked(sections)).toEqual([false, false]);
  });

  it("makes an event in a space with a Google calendar when the one last picked has none", () => {
    expect(shown(dayStickChoices("Dentist", onDay({ eventSpace: calendar })))).toEqual([
      ["Make it in Garden", ["New task “Dentist”"]],
      ["Make it in Family", ["New event “Dentist”"]],
    ]);
    expect(shown(dayStickChoices("Dentist", onDay({ eventSpace: undefined })))).toEqual([
      ["Make it in Garden", ["New task “Dentist”"]],
    ]);
  });

  it("puts what it makes first for a line typed as a task", () => {
    expect(shown(dayStickChoices("compost", onDay(), true))).toEqual([
      ["Make it in Garden", ["New task “compost”", "New event “compost”"]],
      ["Without a date", ["Compost bin lid · Home", "Buy compost · Garden"]],
    ]);
  });
});
