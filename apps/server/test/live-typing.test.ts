import { reset, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { a4Portrait, itemPageId, lockSilence } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Here, Locks, Typed } from "@foyer/shared/gen/foyer/sync/v1/live_pb";
import type { ChangeResult } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { theHousehold } from "../src/household";
import { dailyPointLimit } from "../src/live";
import {
  Device,
  idOf,
  itemCreate,
  itemDelete,
  itemMove,
  itemSetParent,
  itemSetTitle,
  listLineChange,
  listLineCreate,
  pageCreate,
  signIn,
  spaceCreate,
  taskTick,
  textBlockCreate,
  textGroupCreate,
  together,
} from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";

const home = spaceCreate({ name: "Home", kind: SpaceKind.SHARED });
const garden = spaceCreate({ name: "Garden", kind: SpaceKind.SHARED });
const homeId = idOf(home);
const gardenId = idOf(garden);
const note = itemCreate({ spaceId: homeId, kind: ItemKind.NOTE, title: "Tuesday" });
const notePage = pageCreate({
  pageId: itemPageId(idOf(note)),
  kind: PageKind.ITEM,
  itemId: idOf(note),
  ...a4Portrait,
});
const tuesday = idOf(notePage);

const devices: Device[] = [];

type Connected = Device & { memberId: string };

async function connect(email: string): Promise<Connected> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return Object.assign(device, { memberId });
}

async function inList(spaceId: string, ...emails: string[]): Promise<Connected[]> {
  const connected: Connected[] = [];
  for (const email of emails) {
    const device = await connect(email);
    device.enterList(spaceId);
    await device.next("here");
    connected.push(device);
  }
  for (const device of connected) await device.all("here");
  return connected;
}

async function listOf(device: Device) {
  const line = listLineCreate({ spaceId: homeId, position: "V", markdown: "Seeds" });
  const task = itemCreate({ spaceId: homeId, title: "Buy milk" });
  const under = itemCreate({ spaceId: homeId, title: "Fix the fence" });
  await device.push(line, task, under);
  await device.updates();
  return { line: idOf(line), task: idOf(task), under: idOf(under) };
}

function describeHere({ pageId, listSpaceId, members }: Here) {
  return {
    pageId,
    listSpaceId,
    members: members.map(({ memberId, position }) =>
      position ? { memberId, x: position.x, y: position.y } : { memberId },
    ),
  };
}

function describeLocks({ pageId, listSpaceId, lines }: Locks) {
  return {
    pageId,
    listSpaceId,
    lines: lines.map(({ lineId, memberId }) => ({ lineId, memberId })),
  };
}

function describeTyped({ memberId, lineId, text, caret }: Typed) {
  return { memberId, lineId, text, caret };
}

function resultsOf(results: ChangeResult[]) {
  return results.map(({ result }) =>
    result.case === "refused" ? { refused: result.value.reason } : { committed: true },
  );
}

function fakeClock(now = Date.now()) {
  vi.useFakeTimers({ toFake: ["Date"], now });
}

function storeTodaysPoints(points: number) {
  return runInDurableObject(theHousehold(), (_, { storage }) => {
    const day = new Date().toISOString().slice(0, 10);
    storage.sql.exec("INSERT INTO live_points (day, points) VALUES (?, ?)", day, points);
  });
}

const refusedForWriting = { refused: "Someone else is writing here." };

beforeEach(async () => {
  const device = await Device.connect((await signIn(alex)).token);
  await device.welcome();
  await device.push(home, garden, note, notePage);
  device.close();
});

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  await reset();
});

describe("who is in a space's list", () => {
  it("tells every device in the list who else is there, without positions", async () => {
    const [alexs] = (await inList(homeId, alex)) as [Connected];
    const sams = await connect(sam);

    sams.enterList(homeId);

    expect(describeHere(await sams.next("here"))).toEqual({
      pageId: "",
      listSpaceId: homeId,
      members: [{ memberId: alexs.memberId }],
    });
    expect(describeHere(await alexs.next("here")).members).toEqual([{ memberId: sams.memberId }]);
  });

  it("tells nobody in another space's list, nor on a page", async () => {
    const [alexs] = (await inList(homeId, alex)) as [Connected];
    const onPage = await connect(alex);
    onPage.enter(tuesday);
    await onPage.next("here");
    const sams = await connect(sam);

    sams.enterList(gardenId);
    await sams.next("here");

    expect(await alexs.all("here")).toEqual([]);
    expect(await onPage.all("here")).toEqual([]);
  });

  it("keeps a device on its page as it enters the list beside it", async () => {
    const alexs = await connect(alex);
    const sams = await connect(sam);
    alexs.enter(tuesday);
    sams.enter(tuesday);
    await alexs.settle();
    await sams.settle();
    await alexs.all("here");
    await sams.all("here");
    alexs.point(1, 2);
    await sams.next("pointed");

    alexs.enterList(homeId, tuesday);

    expect((await alexs.all("here")).map(describeHere)).toEqual([
      { pageId: tuesday, listSpaceId: "", members: [{ memberId: sams.memberId }] },
      { pageId: "", listSpaceId: homeId, members: [] },
    ]);
    expect(await sams.all("here")).toEqual([]);
    sams.enterList(homeId, tuesday);
    expect(describeHere(await alexs.next("here")).listSpaceId).toBe(homeId);
    const samsHeres = (await sams.all("here")).map(describeHere);
    expect(samsHeres).toContainEqual({
      pageId: tuesday,
      listSpaceId: "",
      members: [{ memberId: alexs.memberId, x: 1, y: 2 }],
    });
  });

  it("puts nobody in the list of a space their member can't see, and tells nobody", async () => {
    const alexs = await connect(alex);
    const inbox =
      (await alexs.catchUp())
        .flatMap(({ rows }) => rows)
        .flatMap(({ row }) => (row.case === "space" ? [row.value] : []))
        .find((space) => space.kind === SpaceKind.INBOX)?.id ?? "";
    alexs.enterList(inbox);
    await alexs.next("here");
    const sams = await connect(sam);

    sams.enterList(inbox);
    await sams.settle();

    expect(await sams.all("here")).toEqual([]);
    expect(await alexs.all("here")).toEqual([]);
  });

  it("tells the others when someone leaves the list", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];

    sams.leave();

    expect(describeHere(await alexs.next("here")).members).toEqual([]);
  });
});

describe("writing in a space's list", () => {
  it("tells the others in the list who is writing in a line or a task's title", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line, task } = await listOf(alexs);
    await sams.updates();

    alexs.lock(line);
    expect(describeLocks(await sams.next("locks"))).toEqual({
      pageId: "",
      listSpaceId: homeId,
      lines: [{ lineId: line, memberId: alexs.memberId }],
    });

    alexs.lock(task);
    expect(describeLocks(await sams.next("locks")).lines).toEqual([
      { lineId: task, memberId: alexs.memberId },
    ]);
  });

  it("tells a device that enters the list where someone is writing", async () => {
    const [alexs] = (await inList(homeId, alex)) as [Connected];
    const { line } = await listOf(alexs);
    alexs.lock(line);
    await alexs.settle();
    const sams = await connect(sam);

    sams.enterList(homeId);

    expect(describeLocks(await sams.next("locks")).lines).toEqual([
      { lineId: line, memberId: alexs.memberId },
    ]);
  });

  it("ignores a lock on a line of a list the device isn't in", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);
    alexs.enterList(gardenId);
    await alexs.settle();
    await sams.all("here");

    alexs.lock(line);
    await alexs.settle();

    expect(await sams.all("locks")).toEqual([]);
  });

  it("refuses another member's changes to a held line's text, deleting it, turning it or moving it under a task", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line, task } = await listOf(alexs);
    alexs.lock(line);
    await sams.next("locks");

    const { results } = await sams.push(
      listLineChange({ case: "listLineEdit", value: { lineId: line, markdown: "Bulbs" } }),
      listLineChange({ case: "listLineToTask", value: { lineId: line, title: "Seeds" } }),
      listLineChange({
        case: "listLineMove",
        value: { lineId: line, parentId: task, position: "V" },
      }),
      listLineChange({ case: "listLineDelete", value: { lineId: line } }),
      listLineChange({
        case: "listLineMove",
        value: { lineId: line, parentId: "", position: "Z" },
      }),
    );

    expect(resultsOf(results)).toEqual([
      refusedForWriting,
      refusedForWriting,
      refusedForWriting,
      refusedForWriting,
      { committed: true },
    ]);
  });

  it("refuses another member's rename of a held task, deleting it or turning it into a line, but lets them tick it and move it", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { task, under } = await listOf(alexs);
    alexs.lock(task);
    await sams.next("locks");

    const { results } = await sams.push(
      itemSetTitle(task, "Buy oat milk"),
      listLineChange({ case: "taskToListLine", value: { itemId: task, markdown: "Buy milk" } }),
      itemDelete(task),
      taskTick({ itemId: task }),
      itemSetParent(task, under),
    );

    expect(resultsOf(results)).toEqual([
      refusedForWriting,
      refusedForWriting,
      refusedForWriting,
      { committed: true },
      { committed: true },
    ]);
  });

  it("refuses deleting a held task among others, all or none", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { task, under } = await listOf(alexs);
    alexs.lock(task);
    await sams.next("locks");
    const both = together([itemDelete(under), itemDelete(task)]);

    const { results } = await sams.push(...both);

    expect(resultsOf(results)).toEqual([refusedForWriting, refusedForWriting]);
  });

  it("lets the writer change the line they hold, and keeps it theirs as they save it", async () => {
    fakeClock();
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { task } = await listOf(alexs);
    alexs.lock(task);
    await sams.next("locks");

    vi.advanceTimersByTime(lockSilence - 1000);
    expect(resultsOf((await alexs.push(itemSetTitle(task, "Buy oat milk"))).results)).toEqual([
      { committed: true },
    ]);
    vi.advanceTimersByTime(lockSilence - 1000);

    expect(resultsOf((await sams.push(itemSetTitle(task, "Buy milk"))).results)).toEqual([
      refusedForWriting,
    ]);
  });

  it("ends the lock on a line once it's gone, or its task leaves the space", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line, task } = await listOf(alexs);

    alexs.lock(line);
    await sams.next("locks");
    await alexs.push(listLineChange({ case: "listLineDelete", value: { lineId: line } }));
    expect(describeLocks(await sams.next("locks")).lines).toEqual([]);

    alexs.lock(task);
    await sams.next("locks");
    await alexs.push(itemMove(task, gardenId));
    expect(describeLocks(await sams.next("locks")).lines).toEqual([]);
  });

  it("keeps a line turned into a task locked to its writer", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);
    alexs.lock(line);
    await sams.next("locks");

    await alexs.push(
      listLineChange({ case: "listLineToTask", value: { lineId: line, title: "Seeds" } }),
    );

    expect(resultsOf((await sams.push(itemSetTitle(line, "Bulbs"))).results)).toEqual([
      refusedForWriting,
    ]);
  });

  it("ends the lock after a silence, and tells the others", async () => {
    fakeClock();
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);
    alexs.lock(line);
    await sams.next("locks");

    vi.advanceTimersByTime(lockSilence);
    await runDurableObjectAlarm(theHousehold());

    expect(describeLocks(await sams.next("locks")).lines).toEqual([]);
  });
});

describe("typing live", () => {
  it("passes what someone types in a list on to the other members there, never back", async () => {
    const [alexs, alexsPhone, sams] = (await inList(homeId, alex, alex, sam)) as [
      Connected,
      Connected,
      Connected,
    ];
    const { line } = await listOf(alexs);
    await alexsPhone.updates();
    await sams.updates();

    alexs.typing(line, "Seeds **and** bulbs", 9);

    expect(describeTyped(await sams.next("typed"))).toEqual({
      memberId: alexs.memberId,
      lineId: line,
      text: "Seeds **and** bulbs",
      caret: 9,
    });
    expect(await alexs.all("typed")).toEqual([]);
    expect(await alexsPhone.all("typed")).toEqual([]);
  });

  it("takes the line for the typist, and keeps it while they type", async () => {
    fakeClock();
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { task } = await listOf(alexs);

    alexs.typing(task, "Buy oat milk");
    expect(describeLocks(await sams.next("locks")).lines).toEqual([
      { lineId: task, memberId: alexs.memberId },
    ]);
    vi.advanceTimersByTime(lockSilence - 1000);
    alexs.typing(task, "Buy oat milk!");
    await alexs.settle();
    vi.advanceTimersByTime(lockSilence - 1000);

    expect(resultsOf((await sams.push(itemSetTitle(task, "Buy milk"))).results)).toEqual([
      refusedForWriting,
    ]);
    expect(await sams.all("locks")).toEqual([]);
  });

  it("passes nothing on from a line someone else holds, and tells the typist who holds it", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);
    alexs.lock(line);
    await sams.next("locks");

    sams.typing(line, "Bulbs");

    expect(describeLocks(await sams.next("locks")).lines).toEqual([
      { lineId: line, memberId: alexs.memberId },
    ]);
    expect(await alexs.all("typed")).toEqual([]);
  });

  it("passes nothing on from a line of a list the device isn't in", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);
    alexs.enterList(gardenId);
    await alexs.settle();

    alexs.typing(line, "Bulbs");
    await alexs.settle();

    expect(await sams.all("typed")).toEqual([]);
  });

  it("passes what someone types in a page's text on to the others on the page", async () => {
    const alexs = await connect(alex);
    const sams = await connect(sam);
    for (const device of [alexs, sams]) {
      device.enterList(homeId, tuesday);
      await device.settle();
    }
    const group = textGroupCreate({ pageId: tuesday });
    const block = textBlockCreate({ groupId: idOf(group), order: "V", markdown: "Shopping" });
    await alexs.push(group, block);

    alexs.typing(idOf(block), "# Shopping list", 13);

    expect(describeTyped(await sams.next("typed"))).toMatchObject({
      lineId: idOf(block),
      text: "# Shopping list",
      caret: 13,
    });
    expect(describeLocks(await sams.next("locks")).pageId).toBe(tuesday);
  });

  it("passes on 4 typings a second, and drops the ones sent faster", async () => {
    fakeClock();
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);

    for (const text of ["S", "Se", "See", "Seed", "Seeds", "Seeds!"]) alexs.typing(line, text);
    await alexs.settle();
    expect((await sams.all("typed")).map(({ text }) => text)).toEqual(["S", "Se", "See", "Seed"]);

    vi.advanceTimersByTime(250);
    alexs.typing(line, "Seeds!!");
    expect((await sams.next("typed")).text).toBe("Seeds!!");
  });

  it("passes nothing on longer than a line can be", async () => {
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);

    alexs.typing(line, "a".repeat(10_001));
    await alexs.settle();

    expect(await sams.all("typed")).toEqual([]);
  });

  it("counts typing towards the day's limit, and passes no more once it's reached", async () => {
    fakeClock();
    await storeTodaysPoints(dailyPointLimit - 1);
    const [alexs, sams] = (await inList(homeId, alex, sam)) as [Connected, Connected];
    const { line } = await listOf(alexs);

    alexs.typing(line, "Seeds");
    expect((await sams.next("typed")).text).toBe("Seeds");
    await sams.next("liveLimit");
    await alexs.next("liveLimit");

    vi.advanceTimersByTime(1000);
    alexs.typing(line, "Seeds!");
    await alexs.next("liveLimit");
    expect(await sams.all("typed")).toEqual([]);
    expect(await theHousehold().positionsToday()).toBe(dailyPointLimit + 1);
  });
});
