import { reset } from "cloudflare:test";
import { a4Portrait, dayPageId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportPath } from "../../src/conversion/service";
import { fakeGoogle } from "../../src/fake-google";
import { connectGoogle, work } from "../calendar-helpers";
import { closeApps, OpenApp } from "../documents/open-app";
import {
  budgetItemCreate,
  itemCreate,
  itemSetRepeat,
  itemSetTitle,
  madeAt,
  pageCreate,
  strokeAdd,
  taskTick,
} from "../sync-device";
import {
  change,
  convert,
  make,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  open,
  openNewApp,
  type Person,
  putPicture,
  reportFor,
  spaceOfKind,
  tamper,
  type,
} from "./home";

let alex: Person;
let garden: string;
let secret: string;
let bins: string;
let dinner: string;
let rent: string;
let line: string;
let stroke: string;
let imageId: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-11-21T12:00:00Z") });
  alex = await moveIn("member@example.com");
  await moveIn("housemate@example.com");
  garden = await makeSpace(alex, "Garden");
  await connectGoogle(alex.token, { timeZone: "Europe/London" });
  await work();
  const inbox = await spaceOfKind(alex, SpaceKind.INBOX);
  secret = await make(alex, itemCreate({ spaceId: inbox, title: "Buy Sam a present" }));
  bins = await make(alex, itemCreate({ spaceId: garden, title: "Bins", date: "2026-11-17" }));
  await change(alex, itemSetRepeat(bins, "FREQ=WEEKLY;BYDAY=TU"));
  await change(alex, taskTick({ itemId: bins, occurrence: "2026-11-17", nextDate: "2026-11-24" }));
  dinner = await make(
    alex,
    itemCreate({
      ...{ kind: ItemKind.EVENT, spaceId: garden, title: "Dinner" },
      startsAt: madeAt(Date.parse("2026-11-25T20:00:00Z")),
      endsAt: madeAt(Date.parse("2026-11-25T22:00:00Z")),
    }),
  );
  const budget = await spaceOfKind(alex, SpaceKind.BUDGET);
  rent = await make(alex, budgetItemCreate({ spaceId: budget, title: "Rent" }));
  const { pageId } = await makeNote(alex, garden, "Plan");
  [line = ""] = await type(alex, pageId, { x: 36, y: 40 }, "Dig the beds");
  ({ imageId } = await putPicture(alex, pageId, { y: 200 }));
  stroke = await make(alex, strokeAdd({ pageId }));
});

afterEach(async () => {
  await closeApps();
  moveOut();
  vi.useRealTimers();
  fakeGoogle.reset();
  await reset();
});

describe("a conversion's checks", () => {
  it("all pass when nothing went wrong, having compared something each", async () => {
    expect(await convert()).toEqual([]);

    const { checks } = await reportFor(alex);
    expect(checks).toHaveLength(8);
    for (const { compared } of checks) expect(compared).toBeGreaterThan(0);
  });

  it("find something that never arrived", async () => {
    const lost = () => tamper("DELETE FROM lines WHERE id = ?", line);

    const failed = await convert({ before: { checks: lost } });

    expect(failed).toContain("Nothing is unaccounted for");
    expect(failed).toContain("The words match");
  });

  it("find one word that changed", async () => {
    const changed = () => tamper("UPDATE lines SET text = 'Dig the bed' WHERE id = ?", line);

    expect(await convert({ before: { checks: changed } })).toEqual(["The words match"]);
    const { problems = [] } = (await reportFor(alex)).checks[1] ?? {};
    expect(problems).toMatchObject([{ space: "Garden", words: "Dig the beds" }]);
  });

  it("find something of one person's that others would see", async () => {
    const shown = () => tamper("UPDATE items SET space_id = ? WHERE id = ?", garden, secret);

    expect(await convert({ before: { checks: shown } })).toContain("Everyone sees what they saw");
  });

  it("find something its owner would no longer see", async () => {
    const hidden = () =>
      tamper(
        "UPDATE spaces SET shared = 0, owner_id = (SELECT id FROM members WHERE id <> ?) WHERE item_id = ?",
        alex.memberId,
        garden,
      );

    expect(await convert({ before: { checks: hidden } })).toContain("Everyone sees what they saw");
  });

  it("find a task due on another day, one no longer ticked, and one ticked by someone else", async () => {
    const later = () => tamper("UPDATE items SET starts = '2026-12-01' WHERE id = ?", bins);
    expect(await convert({ before: { checks: later } })).toContain("Today matches");

    const anothers = () =>
      tamper(
        "UPDATE ticks SET done_by = (SELECT id FROM members WHERE id <> ?) WHERE item_id = ?",
        alex.memberId,
        bins,
      );
    expect(await convert({ before: { checks: anothers } })).toEqual(["Today matches"]);

    const unticked = () => tamper("DELETE FROM ticks WHERE item_id = ?", bins);
    expect(await convert({ before: { checks: unticked } })).toContain("Today matches");
  });

  it("find an event at another time", async () => {
    const earlier = () =>
      tamper("UPDATE items SET time_zone = 'Europe/Madrid' WHERE id = ?", dinner);

    expect(await convert({ before: { checks: earlier } })).toEqual(["The calendar matches"]);
  });

  it("find a cent that's missing from the Budget", async () => {
    const cheaper = () => tamper("UPDATE budget_items SET amount = 4499 WHERE item_id = ?", rent);

    expect(await convert({ before: { checks: cheaper } })).toEqual(["The Budget matches"]);
  });

  it("find a picture that isn't the same file", async () => {
    const other = () => tamper("UPDATE pictures SET thumbnail = x'ff' WHERE id = ?", imageId);

    expect(await convert({ before: { checks: other } })).toEqual(["The pictures match"]);
  });

  it("find a stroke that's missing, and one drawn by someone else", async () => {
    const erased = () => tamper("DELETE FROM strokes WHERE id = ?", stroke);
    expect(await convert({ before: { checks: erased } })).toContain("The ink matches");

    const wider = () => tamper("UPDATE strokes SET size = 9 WHERE id = ?", stroke);
    expect(await convert({ before: { checks: wider } })).toEqual(["The ink matches"]);
  });

  it("keep what only one person sees out of everyone else's report", async () => {
    const sam = await moveIn("housemate@example.com");
    const changed = () => tamper("UPDATE items SET title = 'Buy Sam a gift' WHERE id = ?", secret);

    expect(await convert({ before: { checks: changed } })).toEqual(["The words match"]);

    const told = async (person: Person) => JSON.stringify(await reportFor(person));
    expect(await told(alex)).toContain("Buy Sam a present");
    expect(await told(sam)).not.toContain("present");
    expect((await reportFor(sam)).checks[1]?.wrong).toBeGreaterThan(0);
  });
});

describe("a conversion", () => {
  it("starts again from today's household, forgetting what was converted before", async () => {
    await convert();
    const before = await openNewApp(alex);
    const app = await OpenApp.open(alex);
    expect(app.state.rows.item.get(secret)?.title).toBe("Buy Sam a present");
    await change(alex, itemSetTitle(secret, "Buy Sam a cake"));

    const disconnected = () => app.shows(({ connection }) => expect(connection).not.toBe("open"));
    expect(await convert({ before: { ink: disconnected } })).toEqual([]);

    const after = await openNewApp(alex);
    expect(after.items.get(secret)?.title).toBe("Buy Sam a cake");
    expect([...after.items.keys()].sort()).toEqual([...before.items.keys()].sort());
    expect([...after.lines.keys()].sort()).toEqual([...before.lines.keys()].sort());
    expect([...after.drawings.keys()]).toEqual([...before.drawings.keys()]);
    app.goOnline();
    await app.shows(({ rows }) => expect(rows.item.get(secret)?.title).toBe("Buy Sam a cake"));
  });

  it("stops when today's household changes while it's being converted", async () => {
    const typing = () => change(alex, itemSetTitle(secret, "Buy Sam a cake"));

    await expect(convert({ before: { checks: typing } })).rejects.toThrow("Convert it again");
    expect(await convert()).toEqual([]);
  });

  it("only reads today's household", async () => {
    const rowsNow = async () => {
      const replies = await alex.device.catchUp();
      return replies.flatMap(({ rows }) => rows.map(({ row }) => row));
    };
    const before = await rowsNow();

    await convert();

    expect(await rowsNow()).toEqual(before);
  });

  it("lets nobody use the new store until it's done", async () => {
    const pageId = dayPageId("2026-11-21");
    await change(alex, pageCreate({ pageId, kind: PageKind.DAY, ...a4Portrait }));
    const statuses: number[] = [];
    const opening = async () => statuses.push((await open(alex, reportPath)).status);
    const connecting = async () => {
      const app = await OpenApp.open(alex, { connected: false });
      app.goOnline();
      await app.shows(({ connection }) => expect(connection).toBe("lost"));
    };

    expect(await convert({ before: { ink: connecting, checks: opening } })).toEqual([]);

    expect(statuses).toEqual([503]);
    await OpenApp.open(alex);
  });
});
