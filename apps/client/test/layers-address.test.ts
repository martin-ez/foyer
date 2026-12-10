import { create } from "@bufbuild/protobuf";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { describe, expect, it } from "vitest";
import {
  itemIn,
  layersParams,
  openedFor,
  openIn,
  reopened,
  sameOpen,
} from "../src/shell/layers-address";

const home = "019a8f4e-5c00-7000-8000-0000000000a1";
const task = create(ItemSchema, {
  id: "019a8f4e-5c00-7000-8000-000000000001",
  kind: ItemKind.TASK,
  spaceId: home,
  title: "Light bulbs",
});
const event = create(ItemSchema, {
  id: "019a8f4e-5c00-7000-8000-000000000002",
  kind: ItemKind.EVENT,
  spaceId: home,
  title: "Party",
});
const note = create(ItemSchema, {
  id: "019a8f4e-5c00-7000-8000-000000000003",
  kind: ItemKind.NOTE,
  spaceId: home,
  title: "Spring planting",
});
const items: ReadonlyMap<string, Item> = new Map(
  [task, event, note].map((item) => [item.id, item]),
);

describe("openedFor and itemIn", () => {
  it("open a task or an event on its own page, and a note in its space's notebook", () => {
    expect(openedFor(task)).toEqual({ kind: "item", itemId: task.id });
    expect(openedFor(event)).toEqual({ kind: "item", itemId: event.id });
    expect(openedFor(note)).toEqual({ kind: "notebook", spaceId: home, noteId: note.id });
  });

  it("name each layer by the item it holds", () => {
    expect([task, event, note].map((item) => itemIn(openedFor(item)))).toEqual([
      task.id,
      event.id,
      note.id,
    ]);
  });
});

describe("layersParams and openIn", () => {
  it("say nothing without layers, so a view's address stays as it was", () => {
    expect(layersParams([])).toEqual({ open: undefined });
    expect(openIn({})).toEqual([]);
  });

  it("write the items open, bottom to top, and read them back", () => {
    const open = [note.id, task.id, event.id];

    expect(layersParams(open)).toEqual({ open });
    expect(openIn(layersParams(open))).toEqual(open);
  });

  it("read one item, as the address gives a parameter it holds once", () => {
    expect(openIn({ open: task.id })).toEqual([task.id]);
  });

  it("leave out an empty item", () => {
    expect(openIn({ open: "" })).toEqual([]);
    expect(openIn({ open: [task.id, "", note.id] })).toEqual([task.id, note.id]);
  });
});

describe("sameOpen", () => {
  it("is the same items in the same order", () => {
    expect(sameOpen([task.id, note.id], [task.id, note.id])).toBe(true);
    expect(sameOpen([], [])).toBe(true);
    expect(sameOpen([task.id, note.id], [note.id, task.id])).toBe(false);
    expect(sameOpen([task.id], [task.id, note.id])).toBe(false);
  });
});

describe("reopened", () => {
  it("opens the items again in their order, with each note in its notebook", () => {
    expect(reopened([event.id, note.id, task.id], items)).toEqual([
      { kind: "item", itemId: event.id },
      { kind: "notebook", spaceId: home, noteId: note.id },
      { kind: "item", itemId: task.id },
    ]);
  });

  it("leaves out an item the member doesn't see, keeping the others in order", () => {
    const unseen = "019a8f4e-5c00-7000-8000-0000000000ff";

    expect(reopened([task.id, unseen, note.id], items)).toEqual([
      { kind: "item", itemId: task.id },
      { kind: "notebook", spaceId: home, noteId: note.id },
    ]);
    expect(reopened([unseen], items)).toEqual([]);
  });

  it("opens a note moved to another space in its new space's notebook", () => {
    const garden = "019a8f4e-5c00-7000-8000-0000000000a2";
    const moved = new Map([[note.id, { ...note, spaceId: garden }]]);

    expect(reopened([note.id], moved)).toEqual([
      { kind: "notebook", spaceId: garden, noteId: note.id },
    ]);
  });
});
