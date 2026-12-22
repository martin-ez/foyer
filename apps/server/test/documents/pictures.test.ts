import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  change,
  checkDevices,
  type Device,
  join,
  lineCreate,
  makeSpace,
  runAlarm,
  theStore,
} from "./device";

const day = 24 * 60 * 60 * 1000;

let alex: Device;
let sam: Device;
let home: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  await sam.sync();
});

afterEach(async () => {
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

/** A file the store takes for a JPEG of a size. */
function jpeg(width: number, height: number, bytes = 64): Uint8Array {
  const file = new Uint8Array(bytes);
  file.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff]);
  file.set([width >> 8, width & 0xff], 9);
  file.set([0xff, 0xd9], bytes - 2);
  return file;
}

const picture = jpeg(1600, 1200, 400);
const thumbnail = jpeg(512, 384);

const upload = (device: Device, pictureId: string, files = { picture, thumbnail }) =>
  theStore().keepPicture(device.memberId, { pictureId, ...files });

const read = (device: Device, pictureId: string) =>
  runInDurableObject(theStore(), (store) => [
    store.picture(device.memberId, pictureId, "picture"),
    store.picture(device.memberId, pictureId, "thumbnail"),
  ]);

function shows(lineId: string, parentId: string, pictureId: string) {
  const size = { width: 1600, height: 1200 };
  const values = { kind: LineKind.PICTURE, picture: { pictureId, ...size } };
  return lineCreate(lineId, parentId, "", values);
}

describe("a picture's files", () => {
  it("reach whoever sees a line that shows it, whichever arrives first", async () => {
    const [shared, own, line] = [newId(), newId(), newId()];
    expect(await upload(alex, shared)).toBe("uploaded");
    expect(await read(alex, shared)).toEqual([null, null]);
    await alex.make(shows(line, home, shared), shows(newId(), alex.space(SpaceKind.INBOX), own));
    expect(await read(alex, own)).toEqual([null, null]);
    expect(await upload(alex, own)).toBe("uploaded");

    expect(await read(alex, own)).toEqual([picture, thumbnail]);
    expect(await read(sam, own)).toEqual([null, null]);
    expect(await read(sam, shared)).toEqual([picture, thumbnail]);

    await alex.make(change("move", { id: line, parentId: alex.space("Personal") }));
    expect(await read(sam, shared)).toEqual([null, null]);
    expect(await read(alex, shared)).toEqual([picture, thumbnail]);
  });

  it("keep the first upload of an id, and refuse files that aren't a picture's", async () => {
    const id = newId();
    await alex.make(shows(newId(), home, id));
    await upload(alex, id);
    const other = { picture: jpeg(800, 600), thumbnail: jpeg(400, 300) };

    expect(await upload(sam, id, other)).toBe("uploaded");
    expect(await read(sam, id)).toEqual([picture, thumbnail]);
    expect(await upload(alex, "view")).toEqual({
      refused: "A picture's id must be a UUID version 7.",
    });
    expect(await upload(alex, newId(), { picture: jpeg(2400, 1800), thumbnail })).toEqual({
      refused: "A picture can't be more than 1920 pixels on its longest side.",
    });
  });

  it("are erased 30 days after the last line that shows it is deleted", async () => {
    const start = Date.UTC(2026, 11, 22);
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const [kept, dropped, unused, line] = [newId(), newId(), newId(), newId()];
    for (const id of [kept, dropped, unused]) await upload(alex, id);
    await alex.make(shows(newId(), home, kept), shows(line, home, dropped));
    vi.setSystemTime(start + 40 * day);
    await alex.make(change("delete", { id: line }));

    vi.setSystemTime(start + 69 * day);
    await runAlarm();
    expect(await alex.make(change("restore", { id: line }))).toEqual([null]);
    expect(await read(sam, dropped)).toEqual([picture, thumbnail]);

    await alex.make(change("delete", { id: line }));
    vi.setSystemTime(start + 99 * day);
    await runAlarm();
    await alex.make(shows(newId(), home, dropped), shows(newId(), home, unused));
    expect(await read(sam, dropped)).toEqual([null, null]);
    expect(await read(sam, unused)).toEqual([null, null]);
    expect(await read(sam, kept)).toEqual([picture, thumbnail]);
  });
});
