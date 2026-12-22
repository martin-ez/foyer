import { reset } from "cloudflare:test";
import { create, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared/documents";
import { StrokeInput, StrokeTool } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import { InkSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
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

/** Stores a drawing with one stroke in an item's document, or in a space when there's no item. */
async function draw(spaceId: string, itemId = "") {
  const drawing = {
    id: newId(),
    itemId,
    spaceId,
    width: 700,
    height: 400,
    guides: "dots",
    date: itemId === "" ? "2026-12-22" : "",
    under: "Bins",
  };
  const stroke = {
    id: newId(),
    drawingId: drawing.id,
    drawnBy: alex.memberId,
    drawnAt: timestampFromMs(Date.UTC(2026, 11, 1)),
    input: StrokeInput.PENCIL,
    tool: StrokeTool.PEN,
    colour: 0x2a3b4c,
    size: 2,
    samples: new Uint8Array([1, 2, 3]),
  };
  const ink = create(InkSchema, { drawings: [drawing], strokes: [stroke] });
  await theStore().keepInk(toBinary(InkSchema, ink));
  return { drawing, stroke };
}

const nothing = { drawings: [], strokes: [] };

describe("stored ink", () => {
  it("says it's there to whoever sees its document, and gives its strokes when asked", async () => {
    const [shared, own] = [newId(), newId()];
    const personal = alex.space("Personal");
    await alex.make(itemCreate(shared, home), itemCreate(own, personal));
    const [inShared, inOwn] = [await draw(home, shared), await draw(personal, own)];
    const onCalendar = await draw(home);

    await Promise.all([alex.sync(), sam.sync()]);

    expect(sam.drawings.get(inShared.drawing.id)).toMatchObject(inShared.drawing);
    expect(sam.drawings.get(onCalendar.drawing.id)).toMatchObject(onCalendar.drawing);
    expect(sam.drawings.has(inOwn.drawing.id)).toBe(false);
    expect(alex.drawings.has(inOwn.drawing.id)).toBe(true);
    expect(await sam.ink(shared)).toMatchObject({
      drawings: [inShared.drawing],
      strokes: [inShared.stroke],
    });
    expect(await sam.ink(home)).toMatchObject({ drawings: [onCalendar.drawing] });
    expect(await alex.ink(own)).toMatchObject({ strokes: [inOwn.stroke] });
    expect(await sam.ink(own)).toMatchObject(nothing);
  });

  it("keeps its item an item, and its shared space shared", async () => {
    const item = newId();
    await alex.make(itemCreate(item, home));
    await draw(home, item);
    const other = await makeSpace(alex, "Calendar");
    await draw(other);

    expect(
      await alex.make(
        change("itemTurnIntoText", { itemId: item }),
        change("spaceSetShared", { spaceId: other, shared: false }),
      ),
    ).toEqual([null, "A shared space that holds something can't be private again."]);

    await sam.sync();
    expect(sam.items.has(item)).toBe(true);
  });

  it("goes where its item goes, and is erased with it", async () => {
    const start = Date.UTC(2026, 11, 22);
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const item = newId();
    await alex.make(itemCreate(item, home));
    const { drawing } = await draw(home, item);
    await sam.sync();

    await alex.make(change("move", { id: item, parentId: alex.space("Personal") }));
    await Promise.all([alex.sync(), sam.sync()]);
    expect(sam.drawings.has(drawing.id)).toBe(false);
    expect(await sam.ink(item)).toMatchObject(nothing);
    expect(alex.drawings.get(drawing.id)?.spaceId).toBe(alex.space("Personal"));

    await alex.make(change("delete", { id: item }));
    expect(await alex.ink(item)).toMatchObject(nothing);
    await alex.make(change("restore", { id: item }));
    expect((await alex.ink(item)).strokes).toHaveLength(1);

    await alex.make(change("delete", { id: item }));
    vi.setSystemTime(start + 30 * day);
    await runAlarm();
    await alex.sync();
    expect(alex.drawings.size).toBe(0);
  });
});
