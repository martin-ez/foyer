import { reset } from "cloudflare:test";
import {
  a4Portrait,
  dayPageId,
  monthPageId,
  monthPageSize,
  newId,
  weekPageId,
  weekPageSize,
} from "@foyer/shared";
import { StrokeInput, StrokeTool } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind as NewSpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { Input, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { theStore } from "../documents/device";
import {
  itemCreate,
  itemSetParent,
  listLineCreate,
  pageCreate,
  spaceCreate,
  stickerPlace,
  strokeAdd,
  strokeErase,
} from "../sync-device";
import {
  change,
  convert,
  make,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  noticed,
  openNewApp,
  putPicture,
  reportFor,
  spaceOfKind,
  type,
  typeOnCalendar,
} from "./home";

const today = Date.parse("2026-11-21T12:00:00Z");
const day = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: today });
});

afterEach(async () => {
  moveOut();
  vi.useRealTimers();
  await reset();
});

describe("converting notes", () => {
  it("turns a note's pages into a document, read from the top down and from left to right", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const { noteId, pageId } = await makeNote(alex, garden, "Trip");
    const added = newId();
    await change(
      alex,
      pageCreate({ pageId: added, kind: PageKind.ITEM, itemId: noteId, ...a4Portrait }),
    );
    const last = await type(alex, added, { x: 36, y: 36 }, "On the second page");
    const right = await type(alex, pageId, { x: 300, y: 400 }, "On the right");
    const left = await type(alex, pageId, { x: 36, y: 400 }, "On the left", "- **Under** it");
    const top = await type(alex, pageId, { x: 36, y: 40 }, "# Packing");
    const { stickerId } = await putPicture(alex, pageId, { caption: "The *beach*", y: 200 });

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.rowsOf(noteId)).toEqual([...top, stickerId, ...left, ...right, ...last]);
    expect(device.items.get(noteId)).toMatchObject({ title: "Trip", task: false });
    expect(device.lines.get(top[0] ?? "")).toMatchObject({
      kind: LineKind.HEADING,
      text: "Packing",
    });
    expect(device.lines.get(left[1] ?? "")).toMatchObject({
      kind: LineKind.BULLET,
      text: "**Under** it",
    });
    expect(device.lines.get(stickerId)?.text).toBe("The \\*beach\\*");
  });

  it("puts what's in the note where its sticker is, and links to what isn't", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const { noteId, pageId } = await makeNote(alex, garden, "Trip");
    const [above = ""] = await type(alex, pageId, { x: 36, y: 40 }, "Above");
    const [below = ""] = await type(alex, pageId, { x: 36, y: 400 }, "Below");
    const inside = await make(alex, itemCreate({ spaceId: garden, title: "Book the train" }));
    const unplaced = await make(alex, itemCreate({ spaceId: garden, title: "Pack" }));
    const elsewhere = await make(alex, itemCreate({ spaceId: garden, title: "Water the plants" }));
    await change(alex, itemSetParent(inside, noteId), itemSetParent(unplaced, noteId));
    await change(alex, stickerPlace({ pageId, itemId: inside, y: 200 }));
    const link = await make(alex, stickerPlace({ pageId, itemId: elsewhere, y: 300 }));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.rowsOf(noteId)).toEqual([above, inside, link, below, unplaced]);
    expect(device.lines.get(link)?.text).toBe(`[](item:${elsewhere})`);
    expect(device.items.get(elsewhere)?.parentId).toBe(garden);
  });

  it("puts notes that aren't in their space's list after it, oldest first", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const newer = await makeNote(alex, garden, "Newer", today - day);
    const older = await makeNote(alex, garden, "Older", today - 5 * day);
    const task = await make(alex, itemCreate({ spaceId: garden }));
    const listed = await makeNote(alex, garden, "Holds a task");
    const held = await make(alex, itemCreate({ spaceId: garden }));
    await change(alex, itemSetParent(held, listed.noteId));
    const [line = ""] = [await make(alex, listLineCreate({ spaceId: garden, position: "zV" }))];

    expect(await convert()).toEqual([]);

    const rows = (await openNewApp(alex)).rowsOf(garden);
    expect(rows.slice(-2)).toEqual([older.noteId, newer.noteId]);
    expect(new Set(rows.slice(0, -2))).toEqual(new Set([task, listed.noteId, line]));
  });

  it("keeps pictures with their files, sizes, and who put them there", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    const own = await spaceOfKind(alex, SpaceKind.PERSONAL);
    const { pageId } = await makeNote(alex, own, "Album");
    const { stickerId, imageId, picture, thumbnail } = await putPicture(alex, pageId);

    expect(await convert()).toEqual([]);

    const line = (await openNewApp(alex)).lines.get(stickerId);
    expect(line).toMatchObject({
      kind: LineKind.PICTURE,
      createdBy: alex.memberId,
      picture: { pictureId: imageId, width: 1920, height: 1440 },
    });
    expect(await theStore().picture(alex.memberId, imageId, "picture")).toEqual(picture);
    expect(await theStore().picture(alex.memberId, imageId, "thumbnail")).toEqual(thumbnail);
    expect(await theStore().picture(sam.memberId, imageId, "picture")).toBeNull();
  });

  it("stores each page's ink as a drawing, with what was under it, and not what was erased", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const { noteId, pageId } = await makeNote(alex, garden, "Plan");
    const [words = ""] = await type(alex, pageId, { x: 36, y: 40 }, "Beds");
    const task = await make(alex, itemCreate({ spaceId: garden, title: "Dig" }));
    await change(alex, stickerPlace({ pageId, itemId: task, x: 50, y: 90 }));
    const kept = await make(
      alex,
      strokeAdd({ pageId, colour: 0x336699, size: 3, input: Input.FINGER, tool: Tool.MONOLINE }),
    );
    const erased = await make(alex, strokeAdd({ pageId }));
    await change(alex, strokeErase([erased]));

    expect(await convert()).toEqual([]);

    const { drawings, strokes } = await (await openNewApp(alex)).ink(noteId);
    expect(drawings).toHaveLength(1);
    expect(drawings[0]).toMatchObject({ itemId: noteId, guides: "lines", date: "" });
    expect(drawings[0]?.width).toBeCloseTo(a4Portrait.width, 2);
    const under = JSON.parse(drawings[0]?.under ?? "");
    expect(under.text).toMatchObject([{ x: 36, y: 40, lines: [{ id: words, text: "Beds" }] }]);
    expect(under.items).toMatchObject([{ item: task, x: 50, y: 90 }]);
    expect(JSON.stringify(under)).not.toContain("Dig");
    expect(strokes.map(({ id }) => id)).toEqual([kept]);
    expect(strokes[0]).toMatchObject({
      ...{ colour: 0x336699, size: 3, drawnBy: alex.memberId },
      ...{ input: StrokeInput.FINGER, tool: StrokeTool.MONOLINE },
    });
  });

  it("keeps an untitled note that holds only a drawing out of view, and lists it", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    const own = await spaceOfKind(alex, SpaceKind.PERSONAL);
    const drawn = await makeNote(alex, own, "");
    await change(alex, strokeAdd({ pageId: drawn.pageId }));
    await type(alex, drawn.pageId, { x: 36, y: 40 }, "");
    const titled = await makeNote(alex, own, "Sketch");
    await change(alex, strokeAdd({ pageId: titled.pageId }));
    const { noteId: linking, pageId } = await makeNote(alex, own, "Links");
    await change(alex, stickerPlace({ pageId, itemId: drawn.noteId, kind: StickerKind.NOTE }));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.has(drawn.noteId)).toBe(false);
    expect(device.has(titled.noteId)).toBe(true);
    expect(device.rowsOf(linking)).toEqual([]);
    const stored = [...device.drawings.values()].filter(({ itemId }) => itemId === "");
    expect(stored.map(({ spaceId }) => spaceId)).toEqual([own]);
    const { notices } = await reportFor(alex);
    expect(notices).toMatchObject([
      { kind: "hidden note", id: stored[0]?.id, space: "Personal", detail: "2026-11-21" },
    ]);
    expect((await reportFor(sam)).notices).toEqual([]);
    expect((await reportFor(sam)).unseen).toBe(1);
  });

  it("puts what was inside a list item beside it, and says where", async () => {
    const alex = await moveIn("member@example.com");
    const garden = await makeSpace(alex, "Garden");
    const { noteId, pageId } = await makeNote(alex, garden, "Shopping");
    const ids = await type(alex, pageId, { x: 36, y: 40 }, "- Seeds", "  - Basil", "- Pots");

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.rowsOf(noteId)).toEqual(ids);
    expect(device.lines.get(ids[1] ?? "")).toMatchObject({ kind: LineKind.BULLET, text: "Basil" });
    expect(await noticed(alex, "nested lists")).toEqual(["Shopping"]);
  });
});

describe("converting calendar pages", () => {
  it("makes a dated note of the words on each page, in a shared space, and stores its ink", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    const garden = await makeSpace(alex, "Garden");
    const pages = [
      { pageId: dayPageId("2026-11-19"), kind: PageKind.DAY, ...a4Portrait },
      { pageId: weekPageId("2026-11-16"), kind: PageKind.WEEK, ...weekPageSize },
      { pageId: monthPageId("2026-11"), kind: PageKind.MONTH, ...monthPageSize("2026-11") },
    ];
    await change(alex, ...pages.map((page) => pageCreate(page)));
    for (const { pageId } of pages) await typeOnCalendar(alex, pageId, garden, "Remember");
    const task = await make(alex, itemCreate({ spaceId: garden, date: "2026-11-19" }));
    const stroke = await make(alex, strokeAdd({ pageId: dayPageId("2026-11-19") }));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(sam);
    const notes = [...device.items.values()].filter(
      ({ parentId, id }) => parentId === garden && id !== task,
    );
    const dated = notes.map(({ title, when }) => [title, when?.starts]);
    expect(dated).toHaveLength(3);
    expect(dated).toContainEqual(["19 November 2026", "2026-11-19"]);
    expect(dated).toContainEqual(["Week of 16 November 2026", "2026-11-16"]);
    expect(dated).toContainEqual(["November 2026", "2026-11-01"]);
    for (const { id } of notes) {
      expect(device.rowsOf(id).map((line) => device.lines.get(line)?.text)).toEqual(["Remember"]);
    }
    const { drawings, strokes } = await device.ink(garden);
    expect(drawings).toMatchObject([{ itemId: "", spaceId: garden, date: "2026-11-19" }]);
    expect(strokes.map(({ id }) => id)).toEqual([stroke]);
  });

  it("fails until there's a shared space for them, and takes the one it's told", async () => {
    const alex = await moveIn("member@example.com");
    const pageId = dayPageId("2026-11-19");
    await change(alex, pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait }));
    const own = await spaceOfKind(alex, SpaceKind.PERSONAL);
    await typeOnCalendar(alex, pageId, own, "Remember");
    await change(alex, strokeAdd({ pageId }));

    expect(await convert()).toEqual(["Nothing is unaccounted for"]);
    expect(await noticed(alex, "calendar page")).toEqual(["19 November 2026"]);

    await makeSpace(alex, "Garden");
    const kitchen = await makeSpace(alex, "Kitchen");
    await change(alex, spaceCreate({ name: "Study", kind: SpaceKind.PERSONAL }));
    await expect(convert({ space: "Study" })).rejects.toThrow("no shared space by that name");
    expect(await convert({ space: "Kitchen" })).toEqual([]);

    const device = await openNewApp(alex);
    const note = [...device.items.values()].find(({ title }) => title === "19 November 2026");
    expect(note?.spaceId).toBe(kitchen);
  });

  it("leaves what only one person can see out of what's kept of a page everyone sees", async () => {
    const alex = await moveIn("member@example.com");
    const sam = await moveIn("housemate@example.com");
    await makeSpace(alex, "Garden");
    const inbox = await spaceOfKind(alex, SpaceKind.INBOX);
    const secret = await make(
      alex,
      itemCreate({ spaceId: inbox, title: "Buy Sam a present", date: "2026-11-21" }),
    );
    const pageId = dayPageId("2026-11-21");
    await change(alex, pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait }));
    await change(alex, strokeAdd({ pageId }));

    expect(await convert()).toEqual([]);

    const sams = await openNewApp(sam);
    expect(sams.has(secret)).toBe(false);
    expect([...sams.drawings.values()].map(({ under }) => under).join()).not.toContain("present");
    expect((await openNewApp(alex)).items.get(secret)?.spaceId).toBe(
      (await openNewApp(alex)).space(NewSpaceKind.INBOX),
    );
  });
});
