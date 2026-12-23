import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change, checkDevices, type Device, itemCreate, join, makeSpace, runAlarm } from "./device";
import { drawAs } from "./stored-ink";

const day = 24 * 60 * 60 * 1000;

let alex: Device;
let sam: Device;
let home: string;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  await makeSpace(alex, "Personal", false);
  await sam.sync();
});

afterEach(async () => {
  await checkDevices();
  vi.useRealTimers();
  await reset();
});

const draw = (spaceId: string, itemId?: string) => drawAs(alex.memberId, spaceId, itemId);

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
