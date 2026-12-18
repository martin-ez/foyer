import { reset, runInDurableObject } from "cloudflare:test";
import { Code, ConnectError } from "@connectrpc/connect";
import { a4Portrait, dayPageId, imageFilePath, itemPageId, newId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ChangeResult, type Row, RowKind } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { theHousehold } from "../src/household";
import { householdMigrations, migrate } from "../src/migrations";
import { backendUrl, imageClient, requestBackend } from "./backend";
import {
  Device,
  idOf,
  itemCreate,
  itemDelete,
  pageCreate,
  signIn,
  spaceCreate,
  spaceSetArchived,
  stickerMove,
  stickerPlace,
  stickerRemove,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";
const day = 24 * 60 * 60 * 1000;

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  await reset();
});

async function connect(email: string) {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return { memberId, token, device };
}

/** A file that starts as a JPEG of this size does, padded to `bytes`. */
function jpegOf(width: number, height: number, bytes = 64): Uint8Array {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const frame = [0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff];
  const file = new Uint8Array(Math.max(bytes, head.length + frame.length + 2));
  file.set([...head, ...frame]);
  file.set([0xff, 0xd9], file.length - 2);
  return file;
}

const picture = jpegOf(1920, 1440, 4000);
const thumbnail = jpegOf(512, 384, 400);

function bearer(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

function upload(
  token: string,
  image: { imageId?: string; pageId: string; picture?: Uint8Array; thumbnail?: Uint8Array },
) {
  const imageId = image.imageId ?? newId();
  const call = imageClient().upload({ picture, thumbnail, ...image, imageId }, bearer(token));
  return call.then(() => imageId);
}

async function refusalOf(call: Promise<unknown>): Promise<{ code?: Code; message?: string }> {
  try {
    await call;
    return {};
  } catch (error) {
    const { code, rawMessage } = ConnectError.from(error);
    return { code, message: rawMessage };
  }
}

function fetchFile(imageId: string, kind: "picture" | "thumbnail", headers: HeadersInit = {}) {
  return requestBackend(`${backendUrl}${imageFilePath(imageId, kind)}`, { headers });
}

async function sharedSpace(device: Device): Promise<string> {
  const create = spaceCreate({ name: "Garden plans", kind: SpaceKind.SHARED });
  await device.push(create);
  await device.updates();
  return idOf(create);
}

async function personalSpace(device: Device): Promise<string> {
  const rows = (await device.catchUp()).flatMap(({ rows }) => rows);
  const spaces = rows.flatMap(({ row }) => (row.case === "space" ? [row.value] : []));
  return spaces.find(({ kind }) => kind === SpaceKind.PERSONAL)?.id ?? "";
}

async function noteIn(device: Device, spaceId: string): Promise<string> {
  const note = itemCreate({ spaceId, kind: ItemKind.NOTE, title: "Spring planting" });
  const page = {
    pageId: itemPageId(idOf(note)),
    kind: PageKind.ITEM,
    itemId: idOf(note),
    ...a4Portrait,
  };
  await device.push(note, pageCreate(page));
  await device.updates();
  return idOf(note);
}

function stickPicture(pageId: string, imageId: string, caption = "") {
  return stickerPlace({ pageId, itemId: "", kind: StickerKind.IMAGE, imageId, caption, x: 50 });
}

function resultOf(result: ChangeResult | undefined) {
  if (result?.result.case === "refused") return { refused: result.result.value.reason };
  return { committed: result?.result.case === "seq" };
}

function stickersIn(rows: Row[]) {
  return rows.flatMap(({ row }) => (row.case === "sticker" ? [row.value] : []));
}

function runAlarm(): Promise<void> {
  return runInDurableObject(theHousehold(), (household) => household.alarm());
}

describe("uploading a picture", () => {
  it("keeps it for a note's page, and lets whoever sees the page fetch it", async () => {
    const { device, token } = await connect(alex);
    const other = await connect(sam);
    const pageId = itemPageId(await noteIn(device, await sharedSpace(device)));

    const imageId = await upload(token, { pageId });

    const fetched = await fetchFile(imageId, "thumbnail", bearer(other.token).headers);
    expect(fetched.status).toBe(200);
    expect(fetched.headers.get("Content-Type")).toBe("image/jpeg");
    expect(fetched.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await fetched.arrayBuffer())).toEqual(thumbnail);
    const full = await fetchFile(imageId, "picture", bearer(token).headers);
    expect(new Uint8Array(await full.arrayBuffer())).toEqual(picture);
  });

  it("has no effect when the same image is sent again", async () => {
    const { device, token } = await connect(alex);
    const pageId = itemPageId(await noteIn(device, await sharedSpace(device)));
    const imageId = await upload(token, { pageId });

    expect(await refusalOf(upload(token, { pageId, imageId }))).toEqual({});
    expect((await fetchFile(imageId, "picture", bearer(token).headers)).status).toBe(200);
  });

  it("refuses files that aren't JPEGs, or are too large, or of different shapes", async () => {
    const { device, token } = await connect(alex);
    const pageId = itemPageId(await noteIn(device, await sharedSpace(device)));
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const cases = [
      [{ picture: png }, "A picture and its thumbnail must be JPEGs."],
      [
        { picture: jpegOf(2400, 1800) },
        "A picture can't be more than 1920 pixels on its longest side.",
      ],
      [{ picture: jpegOf(1920, 1440, 1_500_001) }, "A picture can't be larger than 1500 KB."],
      [
        { thumbnail: jpegOf(1024, 768) },
        "A thumbnail can't be more than 512 pixels on its longest side.",
      ],
      [{ thumbnail: jpegOf(512, 384, 150_001) }, "A thumbnail can't be larger than 150 KB."],
      [{ thumbnail: jpegOf(512, 512) }, "A thumbnail must have its picture's shape."],
    ] as const;

    for (const [files, message] of cases) {
      expect(await refusalOf(upload(token, { pageId, ...files }))).toEqual({
        code: Code.InvalidArgument,
        message,
      });
    }
  });

  it("refuses a page that isn't a note's, or that the member can't see", async () => {
    const alexAt = await connect(alex);
    const samAt = await connect(sam);
    const dayPage = dayPageId("2026-12-18");
    await alexAt.device.push(pageCreate({ pageId: dayPage, kind: PageKind.DAY, ...a4Portrait }));
    const hidden = itemPageId(await noteIn(alexAt.device, await personalSpace(alexAt.device)));

    expect(await refusalOf(upload(alexAt.token, { pageId: dayPage }))).toEqual({
      code: Code.InvalidArgument,
      message: "A picture goes only on a note's page.",
    });
    expect(await refusalOf(upload(alexAt.token, { pageId: dayPageId("2026-12-19") }))).toEqual({
      code: Code.InvalidArgument,
      message: "There's no such page.",
    });
    expect(await refusalOf(upload(samAt.token, { pageId: hidden }))).toEqual({
      code: Code.InvalidArgument,
      message: "There's no such page.",
    });
  });

  it("refuses a note's page in an archived space", async () => {
    const { device, token } = await connect(alex);
    const spaceId = await sharedSpace(device);
    const pageId = itemPageId(await noteIn(device, spaceId));
    await device.push(spaceSetArchived(spaceId, true));

    expect(await refusalOf(upload(token, { pageId }))).toEqual({
      code: Code.InvalidArgument,
      message: "This space is archived. Restore it to change it.",
    });
  });

  it("needs someone signed in", async () => {
    expect(await refusalOf(imageClient().upload({ imageId: newId() }))).toMatchObject({
      code: Code.Unauthenticated,
    });
  });
});

describe("fetching a picture's file", () => {
  it("answers 404 for an image that doesn't exist or whose page the member can't see", async () => {
    const alexAt = await connect(alex);
    const samAt = await connect(sam);
    const hidden = itemPageId(await noteIn(alexAt.device, await personalSpace(alexAt.device)));
    const imageId = await upload(alexAt.token, { pageId: hidden });

    expect((await fetchFile(imageId, "picture", bearer(samAt.token).headers)).status).toBe(404);
    expect((await fetchFile(newId(), "picture", bearer(alexAt.token).headers)).status).toBe(404);
    expect((await fetchFile(imageId, "picture", bearer(alexAt.token).headers)).status).toBe(200);
  });

  it("answers 401 without a session", async () => {
    const { device, token } = await connect(alex);
    const imageId = await upload(token, {
      pageId: itemPageId(await noteIn(device, await sharedSpace(device))),
    });

    expect((await fetchFile(imageId, "thumbnail")).status).toBe(401);
  });
});

describe("sticking a picture", () => {
  it("shows it on its page to everyone who sees the page, with its size from its file", async () => {
    const alexAt = await connect(alex);
    const samAt = await connect(sam);
    const pageId = itemPageId(await noteIn(alexAt.device, await sharedSpace(alexAt.device)));
    await samAt.device.updates();
    const imageId = await upload(alexAt.token, { pageId });

    const place = stickPicture(pageId, imageId, "  Bean wigwam  ");
    const committed = await alexAt.device.push(place);

    expect(resultOf(committed.results[0])).toEqual({ committed: true });
    for (const { device } of [alexAt, samAt]) {
      expect(stickersIn(await device.updates())).toEqual([
        expect.objectContaining({
          id: idOf(place),
          pageId,
          kind: StickerKind.IMAGE,
          itemId: "",
          imageId,
          caption: "Bean wigwam",
          imageWidth: 1920,
          imageHeight: 1440,
          placedBy: alexAt.memberId,
        }),
      ]);
    }
  });

  it("refuses an image not uploaded for its page, or already on another sticker", async () => {
    const { device, token } = await connect(alex);
    const spaceId = await sharedSpace(device);
    const pageId = itemPageId(await noteIn(device, spaceId));
    const otherPage = itemPageId(await noteIn(device, spaceId));
    const elsewhere = await upload(token, { pageId: otherPage });
    const imageId = await upload(token, { pageId });
    await device.push(stickPicture(pageId, imageId));

    const refused = await device.push(
      stickPicture(pageId, newId()),
      stickPicture(pageId, elsewhere),
      stickPicture(pageId, imageId),
    );

    expect(refused.results.map(resultOf)).toEqual([
      { refused: "This picture hasn't been uploaded for this page." },
      { refused: "This picture hasn't been uploaded for this page." },
      { refused: "This picture already shows on another sticker." },
    ]);
  });

  it("refuses a caption over 500 characters, an item, and an image on an item's sticker", async () => {
    const { device, token } = await connect(alex);
    const spaceId = await sharedSpace(device);
    const pageId = itemPageId(await noteIn(device, spaceId));
    const imageId = await upload(token, { pageId });
    const task = itemCreate({ spaceId, title: "Water the beans" });
    await device.push(task);

    const refused = await device.push(
      stickPicture(pageId, imageId, "a".repeat(501)),
      stickerPlace({ pageId, itemId: idOf(task), kind: StickerKind.IMAGE, imageId }),
      stickerPlace({ pageId, itemId: idOf(task), imageId }),
    );

    expect(refused.results.map(resultOf)).toEqual([
      { refused: "A caption can't be longer than 500 characters." },
      { refused: "A picture's sticker links to no item." },
      { refused: "Only a picture's sticker shows an image and a caption." },
    ]);
  });

  it("can be moved and peeled off by anyone who sees the page, and stuck again", async () => {
    const alexAt = await connect(alex);
    const samAt = await connect(sam);
    const pageId = itemPageId(await noteIn(alexAt.device, await sharedSpace(alexAt.device)));
    const imageId = await upload(alexAt.token, { pageId });
    const place = stickPicture(pageId, imageId, "Bean wigwam");
    await alexAt.device.push(place);
    await samAt.device.updates();

    const moved = await samAt.device.push(stickerMove(idOf(place), 200, 300));
    const removed = await samAt.device.push(stickerRemove(idOf(place)));
    const again = await alexAt.device.push(stickPicture(pageId, imageId, "Bean wigwam"));

    expect(resultOf(moved.results[0])).toEqual({ committed: true });
    expect(resultOf(removed.results[0])).toEqual({ committed: true });
    expect(resultOf(again.results[0])).toEqual({ committed: true });
  });

  it("can't be moved once its note's space is archived", async () => {
    const { device, token } = await connect(alex);
    const spaceId = await sharedSpace(device);
    const pageId = itemPageId(await noteIn(device, spaceId));
    const place = stickPicture(pageId, await upload(token, { pageId }));
    await device.push(place, spaceSetArchived(spaceId, true));

    const refused = await device.push(stickerMove(idOf(place), 200, 300));

    expect(resultOf(refused.results[0])).toEqual({
      refused: "This space is archived. Restore it to change it.",
    });
  });

  it("is removed with its note", async () => {
    const { device, token } = await connect(alex);
    const noteId = await noteIn(device, await sharedSpace(device));
    const pageId = itemPageId(noteId);
    const place = stickPicture(pageId, await upload(token, { pageId }));
    await device.push(place);
    await device.updates();

    await device.push(itemDelete(noteId));

    const deleted = (await device.updates()).flatMap(({ row }) =>
      row.case === "deleted" && row.value.kind === RowKind.STICKER ? [row.value.id] : [],
    );
    expect(deleted).toContain(idOf(place));
  });
});

describe("deleting pictures no sticker shows", () => {
  it("deletes a picture's files at its first daily look 30 days after it was peeled off", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 18, 9) });
    const { device, token } = await connect(alex);
    const pageId = itemPageId(await noteIn(device, await sharedSpace(device)));
    const imageId = await upload(token, { pageId });
    const place = stickPicture(pageId, imageId);
    await device.push(place);
    await runAlarm();
    await device.push(stickerRemove(idOf(place)));

    for (let days = 1; days <= 30; days++) {
      vi.setSystemTime(Date.UTC(2026, 11, 18 + days, 9));
      await runAlarm();
    }
    const before = await fetchFile(imageId, "picture", bearer(token).headers);
    vi.setSystemTime(Date.UTC(2026, 11, 18 + 31, 9));
    await runAlarm();

    expect(before.status).toBe(200);
    expect((await fetchFile(imageId, "picture", bearer(token).headers)).status).toBe(404);
  });

  it("keeps a picture a sticker shows, and deletes one never stuck", async () => {
    const start = Date.UTC(2026, 11, 18, 9);
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const { device, token } = await connect(alex);
    const pageId = itemPageId(await noteIn(device, await sharedSpace(device)));
    const shown = await upload(token, { pageId });
    const neverStuck = await upload(token, { pageId });
    await device.push(stickPicture(pageId, shown));

    for (let days = 0; days <= 31; days++) {
      vi.setSystemTime(start + days * day);
      await runAlarm();
    }

    expect((await fetchFile(shown, "thumbnail", bearer(token).headers)).status).toBe(200);
    expect((await fetchFile(neverStuck, "thumbnail", bearer(token).headers)).status).toBe(404);
  });

  it("asks for the household's alarm once a day while it keeps pictures", async () => {
    const start = Date.UTC(2026, 11, 18, 9);
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const { device, token } = await connect(alex);
    const pageId = itemPageId(await noteIn(device, await sharedSpace(device)));
    await upload(token, { pageId });
    await runAlarm();

    const alarm = await runInDurableObject(theHousehold(), (_, { storage }) => storage.getAlarm());

    expect(alarm).toBeLessThanOrEqual(start + day);
  });
});

describe("the storage change for pictures", () => {
  it("keeps the stickers stored before it", async () => {
    const { memberId } = await signIn(alex);
    const stickerId = newId();
    await runInDurableObject(theHousehold(), async (_, { storage }) => {
      await storage.deleteAll();
      const pictures = householdMigrations.findIndex((migration) =>
        String(migration).includes("CREATE TABLE image_files"),
      );
      migrate(storage, householdMigrations.slice(0, pictures));
      const { sql } = storage;
      sql.exec(
        "INSERT INTO members (id, email, google_subject, name, joined_at) VALUES (?, ?, 'dev', 'Alex', 0)",
        memberId,
        alex,
      );
      const spaceId = newId();
      const noteId = newId();
      sql.exec(
        `INSERT INTO spaces (id, kind, name, created_by, created_at) VALUES (?, 'shared', 'Home', ?, 0)`,
        spaceId,
        memberId,
      );
      sql.exec(
        `INSERT INTO items (id, kind, space_id, title, description, created_by, created_at, seq,
           space_at, space_change_id, title_at, title_change_id, description_at,
           description_change_id, date_at, date_change_id)
         VALUES (?, 'note', ?, 'Plans', '', ?, 0, 1, 0, '', 0, '', 0, '', 0, '')`,
        noteId,
        spaceId,
        memberId,
      );
      sql.exec(
        `INSERT INTO pages (id, kind, item_id, width, height, created_by, created_at, seq)
         VALUES (?, 'item', ?, 595, 842, ?, 0, 2)`,
        itemPageId(noteId),
        noteId,
        memberId,
      );
      sql.exec(
        `INSERT INTO stickers (id, page_id, x, y, kind, item_id, placed_at, placed_change_id,
           placed_by, seq, height)
         VALUES (?, ?, 36, 120, 'note', ?, 5, 'change', ?, 3, 0)`,
        stickerId,
        itemPageId(noteId),
        noteId,
        memberId,
      );
      migrate(storage, householdMigrations);
    });

    const kept = await runInDurableObject(theHousehold(), (_, { storage }) =>
      storage.sql
        .exec<{ id: string; kind: string; y: number; image_id: string | null; caption: string }>(
          "SELECT id, kind, y, image_id, caption FROM stickers",
        )
        .toArray(),
    );
    expect(kept).toEqual([{ id: stickerId, kind: "note", y: 120, image_id: null, caption: "" }]);
  });
});
