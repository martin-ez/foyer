import { evictDurableObject, reset, runDurableObjectAlarm } from "cloudflare:test";
import { a4Portrait, dayPageId, itemPageId, lockSilence, weekPageId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Locks } from "@foyer/shared/gen/foyer/sync/v1/live_pb";
import type { ChangeResult } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { theHousehold } from "../src/household";
import {
  Device,
  idOf,
  itemCreate,
  itemMove,
  pageCreate,
  signIn,
  spaceCreate,
  textBlockCreate,
  textChange,
  textGroupCreate,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";
const kim = "flatmate@example.com";

const tuesday = dayPageId("2026-11-17");
const wednesday = dayPageId("2026-11-18");
const itsWeek = weekPageId("2026-11-16");
const nextWeek = weekPageId("2026-11-23");

const devices: Device[] = [];

type Connected = Device & { memberId: string };

async function connect(email: string): Promise<Connected> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return Object.assign(device, { memberId });
}

/** Connects a device for each email, each on its page, once every device has heard who is there. */
async function onPages<Pages extends [email: string, pageId: string][]>(
  ...each: Pages
): Promise<{ [Each in keyof Pages]: Connected }> {
  const connected: Connected[] = [];
  for (const [email, pageId] of each) {
    const device = await connect(email);
    device.enter(pageId);
    connected.push(device);
    await device.next("here");
  }
  for (const device of connected) await device.all("here");
  return connected as { [Each in keyof Pages]: Connected };
}

/** Puts a group of text with two blocks on a day's page, and returns their ids. */
async function textOn(device: Device, pageId: string) {
  const group = textGroupCreate({ pageId });
  const first = textBlockCreate({ groupId: idOf(group), order: "V", markdown: "Shopping" });
  const second = textBlockCreate({ groupId: idOf(group), order: "X", markdown: "Milk" });
  const page = pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait });
  await device.push(page, group, first, second);
  await device.updates();
  return { groupId: idOf(group), first: idOf(first), second: idOf(second) };
}

function describeLocks({ pageId, lines }: Locks) {
  return { pageId, lines: lines.map(({ lineId, memberId }) => ({ lineId, memberId })) };
}

function resultsOf(results: ChangeResult[]) {
  return results.map(({ result }) =>
    result.case === "refused" ? { refused: result.value.reason } : { committed: true },
  );
}

function fakeClock(now = Date.now()) {
  vi.useFakeTimers({ toFake: ["Date"], now });
}

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  await reset();
});

describe("who is writing where", () => {
  it("tells the others on the page who is writing in which line, and never the writer", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);

    alexs.lock(first);

    expect(describeLocks(await sams.next("locks"))).toEqual({
      pageId: tuesday,
      lines: [{ lineId: first, memberId: alexs.memberId }],
    });
    expect(describeLocks(await alexs.next("locks"))).toEqual({ pageId: tuesday, lines: [] });
  });

  it("tells nobody on another page", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, wednesday]);
    const { first } = await textOn(alexs, tuesday);

    alexs.lock(first);
    await alexs.settle();

    expect(await sams.all("locks")).toEqual([]);
  });

  it("tells the others once the writer leaves the line", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await sams.next("locks");

    alexs.unlock(first);

    expect(describeLocks(await sams.next("locks"))).toEqual({ pageId: tuesday, lines: [] });
  });

  it("moves the writer's lock to the next line they write in", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first, second } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await sams.next("locks");

    alexs.lock(second);

    expect(describeLocks(await sams.next("locks")).lines).toEqual([
      { lineId: second, memberId: alexs.memberId },
    ]);
  });

  it("tells a device that enters a page where someone is writing", async () => {
    const [alexs] = await onPages([alex, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await alexs.settle();
    const sams = await connect(sam);

    sams.enter(tuesday);

    expect(describeLocks(await sams.next("locks")).lines).toEqual([
      { lineId: first, memberId: alexs.memberId },
    ]);
  });

  it("tells nothing to a device that enters a page where nobody is writing", async () => {
    const [alexs] = await onPages([alex, tuesday]);
    await textOn(alexs, tuesday);
    const sams = await connect(sam);

    sams.enter(tuesday);
    await sams.next("here");

    expect(await sams.all("locks")).toEqual([]);
  });

  it("ends the lock once the writer leaves the page, enters another, or their connection closes", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    const ways: [string, () => void][] = [
      ["leaves", () => alexs.leave()],
      ["enters another", () => alexs.enter(wednesday)],
    ];

    for (const [, leave] of ways) {
      alexs.enter(tuesday);
      alexs.lock(first);
      expect(describeLocks(await sams.next("locks")).lines).toHaveLength(1);
      leave();
      expect(describeLocks(await sams.next("locks")).lines).toEqual([]);
    }
    alexs.enter(tuesday);
    alexs.lock(first);
    expect(describeLocks(await sams.next("locks")).lines).toHaveLength(1);
    alexs.close();
    expect(describeLocks(await sams.next("locks")).lines).toEqual([]);
  });

  it("keeps who is writing where while the household sleeps", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await sams.next("locks");

    await evictDurableObject(theHousehold());
    const edit = textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } });

    expect(resultsOf((await sams.push(edit)).results)).toEqual([
      { refused: "Someone else is writing here." },
    ]);
  });
});

describe("a day's lines on its week", () => {
  it("tells those on the day's week who is writing in the day's lines", async () => {
    const [alexs, sams, kims] = await onPages([alex, tuesday], [sam, itsWeek], [kim, nextWeek]);
    const { first } = await textOn(alexs, tuesday);

    alexs.lock(first);

    expect(describeLocks(await sams.next("locks"))).toEqual({
      pageId: itsWeek,
      lines: [{ lineId: first, memberId: alexs.memberId }],
    });
    await alexs.settle();
    expect(await kims.all("locks")).toEqual([]);
  });

  it("lets someone on a week write in a day's line, and tells those on the day", async () => {
    const [alexs, sams] = await onPages([alex, itsWeek], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);

    alexs.lock(first);

    expect(describeLocks(await sams.next("locks"))).toEqual({
      pageId: tuesday,
      lines: [{ lineId: first, memberId: alexs.memberId }],
    });
  });

  it("takes no line on a page the device's page doesn't show", async () => {
    const [alexs, sams] = await onPages([alex, nextWeek], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);

    alexs.lock(first);
    await alexs.settle();

    expect(await sams.all("locks")).toEqual([]);
    const edit = textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } });
    expect(resultsOf((await sams.push(edit)).results)).toEqual([{ committed: true }]);
  });

  it("takes no line for a device on no page", async () => {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.leave();

    alexs.lock(first);
    await alexs.settle();

    expect(await sams.all("locks")).toEqual([]);
  });
});

describe("a line someone else is writing in", () => {
  async function samWritingInTheFirstLine() {
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const text = await textOn(alexs, tuesday);
    sams.lock(text.first);
    await alexs.next("locks");
    await sams.next("locks");
    return { alexs, sams, ...text };
  }

  it("refuses changes to its text, deleting it or its group, and moving it to another group", async () => {
    const { alexs, first, groupId } = await samWritingInTheFirstLine();
    const other = textGroupCreate({ pageId: tuesday, y: 400 });
    await alexs.push(other);

    const changes = [
      textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } }),
      textChange({ case: "textBlockDelete", value: { blockId: first } }),
      textChange({ case: "textGroupDelete", value: { groupId } }),
      textChange({
        case: "textBlockMove",
        value: { blockId: first, groupId: idOf(other), order: "V" },
      }),
    ];

    for (const change of changes) {
      expect(resultsOf((await alexs.push(change)).results)).toEqual([
        { refused: "Someone else is writing here." },
      ]);
    }
  });

  it("refuses the whole of an action that changes it", async () => {
    const { alexs, first, second } = await samWritingInTheFirstLine();
    const join = { actionId: "019b2a3c-4d5e-7f60-8a1b-2c3d4e5f6a7b" };

    const { results } = await alexs.push(
      {
        ...textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "A" } }),
        ...join,
      },
      { ...textChange({ case: "textBlockDelete", value: { blockId: second } }), ...join },
    );

    expect(resultsOf(results)).toEqual([
      { refused: "Someone else is writing here." },
      { refused: "Someone else is writing here." },
    ]);
  });

  it("lets the others change its group's other lines, move it within its group, and move or widen its group", async () => {
    const { alexs, first, second, groupId } = await samWritingInTheFirstLine();

    const { results } = await alexs.push(
      textChange({ case: "textBlockEdit", value: { blockId: second, markdown: "Eggs" } }),
      textChange({ case: "textBlockMove", value: { blockId: first, groupId, order: "Z" } }),
      textChange({ case: "textGroupMove", value: { groupId, x: 40, y: 50 } }),
      textChange({ case: "textGroupResize", value: { groupId, width: 200 } }),
    );

    expect(resultsOf(results)).toEqual([
      { committed: true },
      { committed: true },
      { committed: true },
      { committed: true },
    ]);
  });

  it("lets the writer change it, from any of their devices", async () => {
    const { sams, first } = await samWritingInTheFirstLine();
    const samsTablet = await connect(sam);
    samsTablet.enter(tuesday);
    await samsTablet.next("here");

    const edit = (markdown: string) =>
      textChange({ case: "textBlockEdit", value: { blockId: first, markdown } });

    expect(resultsOf((await sams.push(edit("Eggs"))).results)).toEqual([{ committed: true }]);
    expect(resultsOf((await samsTablet.push(edit("Ham"))).results)).toEqual([{ committed: true }]);
  });

  it("takes nothing when someone else asks for it, and tells them who holds it", async () => {
    const { alexs, sams, first } = await samWritingInTheFirstLine();

    alexs.lock(first);

    expect(describeLocks(await alexs.next("locks")).lines).toEqual([
      { lineId: first, memberId: sams.memberId },
    ]);
    await alexs.settle();
    expect(await sams.all("locks")).toEqual([]);
  });

  it("goes over to another device of the writer's that asks for it", async () => {
    const { alexs, sams, first } = await samWritingInTheFirstLine();
    const samsTablet = await connect(sam);
    samsTablet.enter(tuesday);
    await samsTablet.next("here");

    samsTablet.lock(first);
    await samsTablet.settle();
    sams.unlock(first);
    await sams.settle();

    expect(await alexs.all("locks")).toEqual([]);
    const edit = textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } });
    expect(resultsOf((await alexs.push(edit)).results)).toEqual([
      { refused: "Someone else is writing here." },
    ]);
  });

  it("can be changed once the writer leaves it", async () => {
    const { alexs, sams, first } = await samWritingInTheFirstLine();

    sams.unlock(first);
    await alexs.next("locks");
    const edit = textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } });

    expect(resultsOf((await alexs.push(edit)).results)).toEqual([{ committed: true }]);
  });
});

describe("a lock nobody types in", () => {
  it("ends 10 seconds after the writer last said they're writing there, and the others are told", async () => {
    fakeClock();
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await sams.next("locks");

    vi.advanceTimersByTime(lockSilence);
    expect(await runDurableObjectAlarm(theHousehold())).toBe(true);

    expect(describeLocks(await sams.next("locks")).lines).toEqual([]);
    const edit = textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } });
    expect(resultsOf((await sams.push(edit)).results)).toEqual([{ committed: true }]);
  });

  it("lasts while the writer says again that they're writing there", async () => {
    fakeClock();
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await sams.next("locks");

    vi.advanceTimersByTime(lockSilence / 2);
    alexs.lock(first);
    await alexs.settle();
    vi.advanceTimersByTime(lockSilence / 2);
    await runDurableObjectAlarm(theHousehold());

    expect(await sams.all("locks")).toEqual([]);
    vi.advanceTimersByTime(lockSilence / 2);
    expect(await runDurableObjectAlarm(theHousehold())).toBe(true);
    expect(describeLocks(await sams.next("locks")).lines).toEqual([]);
  });

  it("lasts while the writer saves the line", async () => {
    fakeClock();
    const [alexs, sams] = await onPages([alex, tuesday], [sam, tuesday]);
    const { first } = await textOn(alexs, tuesday);
    alexs.lock(first);
    await sams.next("locks");

    vi.advanceTimersByTime(lockSilence / 2);
    await alexs.push(
      textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Eggs" } }),
    );
    vi.advanceTimersByTime(lockSilence / 2);
    await runDurableObjectAlarm(theHousehold());

    expect(await sams.all("locks")).toEqual([]);
    const edit = textChange({ case: "textBlockEdit", value: { blockId: first, markdown: "Ham" } });
    expect(resultsOf((await sams.push(edit)).results)).toEqual([
      { refused: "Someone else is writing here." },
    ]);
  });
});

describe("losing sight of a line", () => {
  it("ends the lock of someone taken off a page they can no longer see, and tells the others", async () => {
    const alexs = await connect(alex);
    const space = spaceCreate({ name: "Home", kind: SpaceKind.SHARED });
    const note = itemCreate({ spaceId: idOf(space), kind: ItemKind.NOTE });
    const page = itemPageId(idOf(note));
    const first = pageCreate({
      pageId: page,
      kind: PageKind.ITEM,
      itemId: idOf(note),
      ...a4Portrait,
    });
    const group = textGroupCreate({ pageId: page });
    const block = textBlockCreate({ groupId: idOf(group) });
    await alexs.push(space, note, first, group, block);
    alexs.enter(page);
    await alexs.next("here");
    const [sams] = await onPages([sam, page]);
    await alexs.next("here");
    sams.lock(idOf(block));
    await alexs.next("locks");
    const own = (await alexs.catchUp())
      .flatMap(({ rows }) => rows)
      .flatMap(({ row }) => (row.case === "space" ? [row.value] : []))
      .find((each) => each.kind === SpaceKind.PERSONAL && each.ownerId === alexs.memberId);

    await alexs.push(itemMove(idOf(note), own?.id ?? ""));

    expect(describeLocks(await alexs.next("locks")).lines).toEqual([]);
  });
});
