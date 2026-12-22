import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  change,
  checkDevices,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
} from "./device";

const noThing = "There's no such item or line.";
const minute = 60 * 1000;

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
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

describe("making an item", () => {
  it("shows it to everyone who sees its space, with everything set on it", async () => {
    const id = newId();
    const when = { starts: "2026-12-22T19:00", ends: "2026-12-23", timeZone: "Europe/Madrid" };
    const values = { title: " Dinner ", task: true, when, icon: "bell", position: "V" };
    const repeat = { repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };

    expect(await alex.make(itemCreate(id, home, { ...values, ...repeat }))).toEqual([null]);

    await syncBoth();
    expect(sam.items.get(id)).toMatchObject({
      ...values,
      ...repeat,
      title: "Dinner",
      parentId: home,
      spaceId: home,
      createdBy: alex.memberId,
    });
  });

  it("keeps one in a private space to its owner", async () => {
    const [inInbox, inPersonal, inside] = [newId(), newId(), newId()];
    const inbox = alex.space(SpaceKind.INBOX);

    await alex.make(
      itemCreate(inInbox, inbox),
      itemCreate(inPersonal, alex.space("Personal")),
      itemCreate(inside, inInbox),
    );

    await syncBoth();
    for (const id of [inInbox, inPersonal, inside]) {
      expect(alex.has(id)).toBe(true);
      expect(sam.has(id)).toBe(false);
    }
    expect(await sam.make(itemCreate(newId(), inbox))).toEqual([noThing]);
  });

  it("puts one at the end without a place, or off the rows when it has a date", async () => {
    const [first, last, dinner] = [newId(), newId(), newId()];

    await alex.make(
      itemCreate(first, home),
      itemCreate(dinner, home, { when: { starts: "2026-12-22" } }),
      lineCreate(last, home, "Keys are in the drawer"),
    );

    await alex.sync();
    expect(alex.rowsOf(home)).toEqual([first, last]);
    expect(alex.items.get(dinner)).toMatchObject({ parentId: home, position: "" });
  });

  it("turns the line it goes in into an item, keeping what its title can't hold", async () => {
    const [line, linked, child] = [newId(), newId(), newId()];
    await alex.make(
      itemCreate(linked, home),
      lineCreate(line, home, `Pay **him** [](item:${linked})`),
    );

    expect(await sam.make(itemCreate(child, line))).toEqual([null]);

    await syncBoth();
    expect(alex.lines.has(line)).toBe(false);
    expect(alex.items.get(line)).toMatchObject({ title: "Pay him", createdBy: alex.memberId });
    const [kept, last] = alex.rowsOf(line);
    expect(alex.lines.get(kept ?? "")?.text).toBe(`Pay **him** [](item:${linked})`);
    expect(last).toBe(child);
  });

  it("refuses one that can't be, or whose id was used", async () => {
    const used = newId();
    await alex.make(lineCreate(used, home, "Milk"));

    expect(
      await alex.make(
        itemCreate("bins", home),
        itemCreate(used, home),
        itemCreate(newId(), newId()),
        itemCreate(newId(), home, { title: "a".repeat(501) }),
        itemCreate(newId(), home, { icon: "Bell!" }),
        itemCreate(newId(), home, { position: "V0" }),
        itemCreate(newId(), home, { when: { starts: "22 December" } }),
        itemCreate(newId(), home, { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE }),
        itemCreate(newId(), home, { budget: { kind: 1, amount: 100n } }),
      ),
    ).toEqual([
      "A new item's or line's id must be a UUID version 7.",
      "An item or a line with this id already exists.",
      noThing,
      "A title can't be longer than 500 characters.",
      "An icon's name is made of lowercase letters, digits and hyphens.",
      "A position is made of 0-9, A-Z and a-z, doesn't end in 0, and is at most 1,000 long.",
      "A date is a day, as in “2026-12-22”, or a day and a time, as in “2026-12-22T19:00”.",
      "Something needs a date to repeat.",
      "Only budget items, and lines in their documents, go in the Budget.",
    ]);
  });
});

describe("changing an item", () => {
  it("shows each change to everyone who sees it", async () => {
    const id = newId();
    await alex.make(itemCreate(id, home));

    expect(
      await sam.make(
        change("itemSetTitle", { itemId: id, title: " Take the bins out " }),
        change("itemSetTask", { itemId: id, task: true }),
        change("itemSetWhen", { itemId: id, when: { starts: "2026-12-22T19:00" } }),
        change("itemSetRepeat", {
          itemId: id,
          repeat: "BYDAY=TU;FREQ=WEEKLY",
          repeatFrom: RepeatFrom.TICK,
        }),
        change("itemSetIcon", { itemId: id, icon: "bin" }),
      ),
    ).toEqual([null, null, null, null, null]);

    await alex.sync();
    expect(alex.items.get(id)).toMatchObject({
      title: "Take the bins out",
      task: true,
      when: { starts: "2026-12-22T19:00", ends: "", timeZone: "" },
      repeat: "FREQ=WEEKLY;BYDAY=TU",
      repeatFrom: RepeatFrom.TICK,
      icon: "bin",
    });

    await alex.make(
      change("itemSetTitle", { itemId: id, title: "" }),
      change("itemSetTask", { itemId: id, task: false }),
      change("itemSetRepeat", { itemId: id }),
      change("itemSetWhen", { itemId: id }),
      change("itemSetIcon", { itemId: id }),
    );

    await sam.sync();
    expect(sam.items.get(id)).toMatchObject({
      title: "",
      task: false,
      repeat: "",
      repeatFrom: RepeatFrom.UNSPECIFIED,
      icon: "",
    });
    expect(sam.items.get(id)?.when).toBe(undefined);
  });

  it("keeps the change to each value made last, whenever it arrives", async () => {
    const id = newId();
    await alex.make(itemCreate(id, home));
    const now = Date.now();

    await alex.makeAt(now - minute, change("itemSetTitle", { itemId: id, title: "Later" }));
    await sam.makeAt(now - 2 * minute, change("itemSetTitle", { itemId: id, title: "Earlier" }));
    await sam.makeAt(now - 2 * minute, change("itemSetIcon", { itemId: id, icon: "bin" }));

    await alex.sync();
    expect(alex.items.get(id)).toMatchObject({ title: "Later", icon: "bin" });
  });

  it("takes a change from a clock ahead as made when it arrives", async () => {
    const id = newId();
    await alex.make(itemCreate(id, home));

    await alex.makeAt(
      Date.now() + 60 * minute,
      change("itemSetTitle", { itemId: id, title: "From tomorrow" }),
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    await sam.make(change("itemSetTitle", { itemId: id, title: "From now" }));

    await alex.sync();
    expect(alex.items.get(id)?.title).toBe("From now");
  });

  it("puts something off the rows at their end when it loses its date", async () => {
    const [line, dinner] = [newId(), newId()];
    await alex.make(
      itemCreate(dinner, home, { when: { starts: "2026-12-22" } }),
      lineCreate(line, home, "Keys"),
    );

    await alex.make(change("itemSetWhen", { itemId: dinner }));

    await alex.sync();
    expect(alex.rowsOf(home)).toEqual([line, dinner]);
  });

  it("refuses values an item can't have, and any on one the member can't see", async () => {
    const [id, repeating, secret] = [newId(), newId(), newId()];
    const when = { starts: "2026-12-22" };
    const repeats = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };
    await alex.make(
      itemCreate(id, home),
      itemCreate(repeating, home, { when, ...repeats }),
      itemCreate(secret, alex.space(SpaceKind.INBOX)),
    );

    expect(
      await alex.make(
        change("itemSetTitle", { itemId: id, title: "a".repeat(501) }),
        change("itemSetIcon", { itemId: id, icon: "A" }),
        change("itemSetWhen", { itemId: id, when: { starts: "2026-12-22", ends: "2026-12-21" } }),
        change("itemSetWhen", { itemId: repeating }),
        change("itemSetRepeat", { itemId: id, ...repeats }),
        change("itemSetRepeat", { itemId: repeating, repeat: "FREQ=DAILY" }),
        change("itemSetRepeat", { itemId: repeating, ...repeats, repeat: "FREQ=HOURLY" }),
        change("itemSetTask", { itemId: home, task: true }),
        change("itemSetWhen", { itemId: home, when }),
      ),
    ).toEqual([
      "A title can't be longer than 500 characters.",
      "An icon's name is made of lowercase letters, digits and hyphens.",
      "Something can't end before it starts.",
      "Something that repeats needs a date.",
      "Something needs a date to repeat.",
      "A rule must say where the next date comes from.",
      "Foyer can't repeat something by this rule.",
      "A space isn't something in a document.",
      "A space isn't something in a document.",
    ]);
    expect(
      await sam.make(
        change("itemSetTitle", { itemId: secret, title: "Found" }),
        change("itemSetTask", { itemId: secret, task: true }),
        change("itemSetWhen", { itemId: secret, when }),
        change("itemSetRepeat", { itemId: secret }),
        change("itemSetIcon", { itemId: secret, icon: "bin" }),
        change("itemTick", { tickId: newId(), itemId: secret }),
        change("itemUntick", { itemId: secret }),
        change("itemTurnIntoText", { itemId: secret }),
      ),
    ).toEqual(Array(8).fill(noThing));
  });
});

describe("ticking a task", () => {
  const tick = (itemId: string, occurrence = "", tickId = newId()) =>
    change("itemTick", { tickId, itemId, occurrence, today: "2026-12-24" });
  const untick = (itemId: string, occurrence = "") => change("itemUntick", { itemId, occurrence });

  it("shows who ticked it, once, to everyone who sees it, until someone unticks it", async () => {
    const [id, tickId] = [newId(), newId()];
    await alex.make(itemCreate(id, home, { task: true }));

    expect(await sam.make(tick(id, "", tickId), tick(id))).toEqual([null, null]);

    await alex.sync();
    expect([...alex.ticks.values()]).toMatchObject([
      { id: tickId, itemId: id, occurrence: "", doneBy: sam.memberId },
    ]);

    await alex.make(untick(id));
    await sam.sync();
    expect(sam.ticks.size).toBe(0);
  });

  it("keeps ticks in a private space to its owner", async () => {
    const id = newId();
    await alex.make(itemCreate(id, alex.space("Personal"), { task: true }), tick(id));

    await syncBoth();
    expect(alex.ticks.size).toBe(1);
    expect(sam.ticks.size).toBe(0);
  });

  it("moves a repeating one on, lasting as long, and unticking brings it back", async () => {
    const id = newId();
    const when = { starts: "2026-12-22T19:00", ends: "2026-12-23T08:00", timeZone: "" };
    const weekly = { repeat: "FREQ=WEEKLY", repeatFrom: RepeatFrom.SCHEDULE };
    await alex.make(itemCreate(id, home, { task: true, when, ...weekly }));

    await alex.make(tick(id, "2026-12-22"));

    await sam.sync();
    expect(sam.items.get(id)?.when).toMatchObject({
      starts: "2026-12-29T19:00",
      ends: "2026-12-30T08:00",
    });
    expect([...sam.ticks.values()]).toMatchObject([{ occurrence: "2026-12-22" }]);

    await sam.make(untick(id, "2026-12-22"));

    await alex.sync();
    expect(alex.items.get(id)?.when).toMatchObject(when);
    expect(alex.ticks.size).toBe(0);
  });

  it("goes past the dates that were missed or skipped, and counts them", async () => {
    const id = newId();
    const counted = { repeat: "FREQ=WEEKLY;COUNT=6", repeatFrom: RepeatFrom.SCHEDULE };
    const when = { starts: "2026-12-08" };
    await alex.make(
      itemCreate(id, home, { task: true, when, ...counted }),
      change("occurrenceSet", { itemId: id, occurrence: "2026-12-08", skipped: true }),
      change("occurrenceSet", { itemId: id, occurrence: "2026-12-29", skipped: true }),
    );

    await alex.make(tick(id, "2026-12-15"));

    await sam.sync();
    expect(sam.items.get(id)).toMatchObject({
      when: { starts: "2027-01-05" },
      repeat: "FREQ=WEEKLY;COUNT=2",
    });

    await sam.make(untick(id, "2026-12-15"));

    await alex.sync();
    expect(alex.items.get(id)).toMatchObject({
      when: { starts: "2026-12-15" },
      repeat: "FREQ=WEEKLY;COUNT=5",
    });
  });

  it("stays on its last date once that's ticked", async () => {
    const id = newId();
    const twice = { repeat: "FREQ=DAILY;UNTIL=20261223", repeatFrom: RepeatFrom.SCHEDULE };
    const when = { starts: "2026-12-23" };
    await alex.make(itemCreate(id, home, { task: true, when, ...twice }));

    expect(await alex.make(tick(id, "2026-12-23"))).toEqual([null]);

    await alex.sync();
    expect(alex.items.get(id)?.when).toMatchObject(when);
    expect([...alex.ticks.values()]).toMatchObject([{ occurrence: "2026-12-23" }]);
  });

  it("stays where it is when a later date is ticked ahead, and then goes past it", async () => {
    const id = newId();
    const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };
    await alex.make(itemCreate(id, home, { task: true, when: { starts: "2026-12-24" }, ...daily }));

    await alex.make(tick(id, "2026-12-25"));
    await alex.sync();
    expect(alex.items.get(id)?.when?.starts).toBe("2026-12-24");

    await alex.make(tick(id, "2026-12-24"));
    await alex.sync();
    expect(alex.items.get(id)?.when?.starts).toBe("2026-12-26");
  });

  it("keeps a rule changed since the tick when it's unticked", async () => {
    const id = newId();
    const { SCHEDULE: repeatFrom } = RepeatFrom;
    const now = Date.now();
    await alex.makeAt(
      now - 3 * minute,
      itemCreate(id, home, {
        task: true,
        when: { starts: "2026-12-24" },
        repeat: "FREQ=DAILY;COUNT=5",
        repeatFrom,
      }),
    );
    await alex.makeAt(now - 3 * minute, tick(id, "2026-12-24"));
    const changed = { itemId: id, repeat: "FREQ=DAILY;COUNT=9", repeatFrom };
    await sam.makeAt(now - 2 * minute, change("itemSetRepeat", changed));

    await alex.makeAt(now - minute, untick(id, "2026-12-24"));

    await alex.sync();
    expect(alex.items.get(id)).toMatchObject({
      when: { starts: "2026-12-24" },
      repeat: "FREQ=DAILY;COUNT=9",
    });
  });

  it("counts from the day it's ticked when its rule says so", async () => {
    const id = newId();
    const rule = { repeat: "FREQ=DAILY;INTERVAL=3", repeatFrom: RepeatFrom.TICK };
    await alex.make(itemCreate(id, home, { task: true, when: { starts: "2026-12-20" }, ...rule }));

    await alex.make(tick(id, "2026-12-20"));

    await alex.sync();
    expect(alex.items.get(id)?.when?.starts).toBe("2026-12-27");
  });

  it("leaves a date changed since the tick, and the later of a tick and an untick", async () => {
    const [moved, late] = [newId(), newId()];
    const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };
    const now = Date.now();
    await alex.make(
      itemCreate(moved, home, { task: true, when: { starts: "2026-12-22" }, ...daily }),
      itemCreate(late, home, { task: true }),
    );

    await alex.makeAt(now - 3 * minute, tick(moved, "2026-12-22"));
    const wanted = { starts: "2027-01-05" };
    await alex.makeAt(now - 2 * minute, change("itemSetWhen", { itemId: moved, when: wanted }));
    await alex.makeAt(now - minute, untick(moved, "2026-12-22"));
    await alex.makeAt(now - minute, untick(late));
    await sam.makeAt(now - 2 * minute, tick(late));

    await alex.sync();
    expect(alex.items.get(moved)?.when).toMatchObject(wanted);
    expect(alex.ticks.size).toBe(0);
  });

  it("hides ticks while something isn't a task, and has them again when it is", async () => {
    const id = newId();
    await alex.make(itemCreate(id, home, { task: true }), tick(id));

    await alex.make(change("itemSetTask", { itemId: id, task: false }));
    expect(await alex.make(tick(id))).toEqual(["Only a task can be ticked."]);
    await alex.make(change("itemSetTask", { itemId: id, task: true }));

    await sam.sync();
    expect([...sam.ticks.values()]).toMatchObject([{ itemId: id }]);
  });

  it("records the occurrence a subtask was for", async () => {
    const [outer, inner] = [newId(), newId()];
    const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };
    await alex.make(
      itemCreate(outer, home, { task: true, when: { starts: "2026-12-22" }, ...daily }),
      itemCreate(inner, outer, { task: true }),
    );

    await alex.make(tick(inner, "2026-12-22"), tick(inner, "2026-12-23"));

    await sam.sync();
    expect([...sam.ticks.values()].map(({ occurrence }) => occurrence).sort()).toEqual([
      "2026-12-22",
      "2026-12-23",
    ]);
  });

  it("refuses a tick that doesn't say what a repeating task needs, or whose id was used", async () => {
    const [id, once, tickId] = [newId(), newId(), newId()];
    const daily = { repeat: "FREQ=DAILY", repeatFrom: RepeatFrom.SCHEDULE };
    await alex.make(
      itemCreate(id, home, { task: true, when: { starts: "2026-12-22" }, ...daily }),
      itemCreate(once, home, { task: true }),
      tick(once, "", tickId),
    );

    expect(
      await alex.make(
        tick(id),
        tick(once, "Tuesday"),
        tick(once, "", "tick"),
        tick(once, "", tickId),
      ),
    ).toEqual([
      "This task repeats, so a tick must say which day it's for, and today.",
      "An occurrence is a day, as in “2026-12-22”.",
      "A tick's id must be a UUID version 7.",
      "A tick with this id already exists.",
    ]);
  });
});

describe("turning an item back into text", () => {
  const turn = (itemId: string) => change("itemTurnIntoText", { itemId });

  it("leaves its title as a line in its place, with its id, for everyone", async () => {
    const [before, id, after] = [newId(), newId(), newId()];
    await alex.make(
      lineCreate(before, home, "Before"),
      itemCreate(id, home, { title: "2 * 3 [maybe]" }),
      lineCreate(after, home, "After"),
    );
    await sam.sync();

    expect(await sam.make(turn(id))).toEqual([null]);

    await syncBoth();
    for (const device of [alex, sam]) {
      expect(device.items.has(id)).toBe(false);
      expect(device.lines.get(id)).toMatchObject({
        text: "2 \\* 3 \\[maybe\\]",
        createdBy: alex.memberId,
      });
      expect(device.rowsOf(home)).toEqual([before, id, after]);
    }
  });

  it("puts a title of several lines on one", async () => {
    const id = newId();
    await alex.make(itemCreate(id, home, { title: "Milk\nEggs" }), turn(id));

    await alex.sync();
    expect(alex.lines.get(id)?.text).toBe("Milk Eggs");
  });

  it("deletes one without a title, which can still be brought back", async () => {
    const id = newId();
    await alex.make(itemCreate(id, home, { title: "" }), turn(id));

    await alex.sync();
    expect(alex.has(id)).toBe(false);

    await alex.make(change("restore", { id }));
    await alex.sync();
    expect(alex.items.has(id)).toBe(true);
  });

  it("keeps an item with anything set on it, or anything in it", async () => {
    const ids = Array.from({ length: 6 }, newId) as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const [task, dated, withIcon, withLine, withItem, ticked] = ids;
    await alex.make(
      itemCreate(task, home, { task: true }),
      itemCreate(dated, home, { when: { starts: "2026-12-22" }, position: "V" }),
      itemCreate(withIcon, home, { icon: "bin" }),
      itemCreate(withLine, home),
      lineCreate(newId(), withLine, ""),
      itemCreate(withItem, home),
      itemCreate(newId(), withItem),
      itemCreate(ticked, home, { task: true }),
      change("itemTick", { tickId: newId(), itemId: ticked }),
      change("itemSetTask", { itemId: ticked, task: false }),
    );

    await alex.make(...[...ids, home].map(turn));

    await alex.sync();
    for (const id of [...ids, home]) expect(alex.items.has(id)).toBe(true);
  });

  it("keeps one linked to from a space the member can't see, without saying so", async () => {
    const [id, line] = [newId(), newId()];
    await alex.make(itemCreate(id, home));
    await sam.make(lineCreate(line, sam.space(SpaceKind.INBOX), `See [](item:${id})`));

    expect(await alex.make(turn(id))).toEqual([null]);
    await alex.sync();
    expect(alex.items.has(id)).toBe(true);

    await sam.make(change("delete", { id: line }));
    await alex.make(turn(id));
    await alex.sync();
    expect(alex.lines.has(id)).toBe(true);

    await sam.make(change("restore", { id: line }));
    await alex.sync();
    expect(alex.items.has(id)).toBe(true);
  });

  it("makes it an item again for a change that was on its way", async () => {
    const ids = Array.from({ length: 4 }, newId) as [string, string, string, string];
    const [dated, filled, linked, moved] = ids;
    await alex.make(...ids.map((id) => itemCreate(id, home)), ...ids.map(turn));
    const [line, other] = [newId(), newId()];

    expect(
      await sam.make(
        change("itemSetWhen", { itemId: dated, when: { starts: "2026-12-22" } }),
        lineCreate(line, filled, "Inside"),
        lineCreate(newId(), home, `See [](item:${linked})`),
        lineCreate(other, home, "Outside"),
        change("move", { id: other, parentId: moved }),
      ),
    ).toEqual(Array(5).fill(null));

    await alex.sync();
    for (const id of ids) {
      expect(alex.items.get(id)?.title).toBe("Bins");
      expect(alex.lines.has(id)).toBe(false);
    }
    expect(alex.rowsOf(moved)).toEqual([other]);
  });
});
