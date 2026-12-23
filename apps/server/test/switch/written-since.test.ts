import { reset } from "cloudflare:test";
import { newId, textOf } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backendUrl, requestBackend } from "../backend";
import {
  convert,
  make,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  open,
  openNewApp,
  type Person,
  type,
} from "../conversion/home";
import {
  type ChangeInit,
  change,
  type Device,
  itemCreate,
  jpeg,
  lineCreate,
  theStore,
} from "../documents/device";
import { itemCreate as createInTodays, taskTick } from "../sync-device";
import { moveToTheNewApp, take } from "./steps";

const address = "/since-the-switch.html";

let alex: Person;
let sam: Person;
let home: string;
let plants: string;
let bins: string;
let trip: string;
let phone: Device;

beforeEach(async () => {
  alex = await moveIn("member@example.com");
  sam = await moveIn("housemate@example.com");
  home = await makeSpace(alex, "Home");
  const task = { kind: ItemKind.TASK, spaceId: home };
  plants = await make(alex, createInTodays({ ...task, title: "Water the plants" }));
  bins = await make(alex, createInTodays({ ...task, title: "Take the bins out" }));
  await make(alex, taskTick({ itemId: bins }));
  const note = await makeNote(alex, home, "Trip");
  await type(alex, note.pageId, { x: 40, y: 40 }, "Passports", "Tickets");
  trip = note.noteId;
  await moveToTheNewApp();
  phone = await openNewApp(alex);
});

afterEach(async () => {
  moveOut();
  await reset();
});

/** Makes changes in the new app, none of which can be refused. */
async function write(...changes: ChangeInit[]): Promise<void> {
  expect(await phone.make(...changes)).toEqual(changes.map(() => null));
  await phone.sync();
}

/** What a member's page lists, each as people read it, without when it was. */
async function listed(person: Person): Promise<string[]> {
  const html = await (await open(person, address)).text();
  return [...html.matchAll(/<li>(.*?)<\/li>/gs)].map(([, item = ""]) =>
    item
      .replace(/<img[^>]*>/, "[picture]")
      .replace(/\d{4}-\d\d-\d\d \d\d:\d\d UTC/, "")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

describe("the page of what was written since the switch", () => {
  it("opens only for someone signed in", async () => {
    expect((await requestBackend(`${backendUrl}${address}`)).status).toBe(401);
    expect((await requestBackend(`${backendUrl}${address}`, { method: "POST" })).status).toBe(405);
    expect((await open(alex, address)).status).toBe(200);
  });

  it("has nothing right after the switch", async () => {
    expect(await listed(alex)).toEqual([]);
    expect(await (await open(alex, address)).text()).toContain("Nothing was written since.");
  });

  it("lists what's new, where it is, when it is and who added it", async () => {
    const party = newId();
    await write(
      itemCreate(party, home, { title: "Party", when: { starts: "2036-12-24T20:00" } }),
      lineCreate(newId(), party, textOf("Ask <everyone>")),
    );

    expect(await listed(sam)).toEqual([
      "Added Party 2036-12-24 20:00 by member",
      "Added Ask &lt;everyone&gt; in Party by member",
    ]);
  });

  it("lists what changed, was ticked or unticked, and was deleted", async () => {
    const old = plants;
    await write(
      change("itemSetTitle", { itemId: old, title: "Water the ferns" }),
      change("itemTick", { itemId: old, tickId: newId() }),
      change("itemUntick", { itemId: bins }),
      change("delete", { id: bins }),
    );

    expect(await listed(sam)).toEqual([
      "Changed Water the ferns changed its name",
      "Ticked Water the ferns by member",
      "Unticked Take the bins out",
      "Deleted Take the bins out by member",
    ]);
  });

  it("lists what was brought back, but not what was deleted soon after it was added", async () => {
    const note = newId();
    await write(itemCreate(note, home, { title: "A mistake" }), change("delete", { id: note }));
    await write(change("delete", { id: plants }), change("restore", { id: plants }));

    expect(await listed(alex)).toEqual(["Changed Water the plants"]);
  });

  it("lists a thing that was moved or deleted once, not again for all that's in it", async () => {
    const inbox = phone.space(SpaceKind.INBOX);
    await write(change("move", { id: trip, parentId: inbox, position: "" }));

    expect(await listed(alex)).toEqual(["Changed Trip changed where it is"]);

    await write(change("delete", { id: trip }));
    expect(await listed(alex)).toEqual(["Deleted Trip by member"]);
  });

  it("lists dates of a series changed on their own", async () => {
    const swim = newId();
    await write(
      itemCreate(swim, home, {
        title: "Swim",
        when: { starts: "2036-12-23T18:00", ends: "2036-12-23T19:00" },
        repeat: "FREQ=WEEKLY;BYDAY=TU",
        repeatFrom: RepeatFrom.SCHEDULE,
      }),
      change("occurrenceSet", { itemId: swim, occurrence: "2036-12-30", skipped: true }),
      change("occurrenceSet", {
        itemId: swim,
        occurrence: "2037-01-06",
        when: { starts: "2037-01-07T18:00", ends: "2037-01-07T19:00" },
      }),
    );

    expect(await listed(alex)).toEqual([
      "Added Swim 2036-12-23 18:00 by member",
      "Changed Swim skipped on 2036-12-30",
      "Changed Swim 2037-01-06 moved to 2037-01-07 18:00",
    ]);
  });

  it("lists what changed in the Budget, with its drafts", async () => {
    const budget = phone.space(SpaceKind.BUDGET);
    const card = newId();
    await write(
      itemCreate(card, budget, {
        title: "Card",
        budget: { kind: BudgetKind.DEBT, amount: 25_00n },
        when: { starts: "2036-12-28" },
        repeat: "FREQ=MONTHLY",
        repeatFrom: RepeatFrom.SCHEDULE,
      }),
      change("debtSetStatement", {
        ...{ statementId: newId(), itemId: card },
        ...{ on: "2036-12-01", balance: 1200_50n },
      }),
      change("draftCreate", { draftId: newId(), name: "Without the car" }),
    );

    expect(await listed(alex)).toEqual([
      "Added Card 2036-12-28 by member",
      "Changed Card balance of 1,200.50 on 2036-12-01 by member",
      "Added Without the car a draft of the Budget by member",
    ]);
  });

  it("shows pictures added since", async () => {
    const pictureId = newId();
    await theStore().keepPicture(alex.memberId, {
      pictureId,
      picture: jpeg(1200, 900),
      thumbnail: jpeg(400, 300),
    });
    const picture = { kind: LineKind.PICTURE, picture: { pictureId, width: 1200, height: 900 } };
    await write(lineCreate(newId(), plants, "", picture));

    expect(await listed(alex)).toEqual(["Added A picture in Water the plants by member[picture]"]);
  });

  it("keeps what's in someone's own spaces from everyone else", async () => {
    await write(itemCreate(newId(), phone.space(SpaceKind.INBOX), { title: "A surprise" }));

    expect(await listed(alex)).toEqual(["Added A surprise by member"]);
    expect(await listed(sam)).toEqual([]);
  });

  it("still lists it after going back, until the next conversion", async () => {
    await write(itemCreate(newId(), home, { title: "Party" }));
    await take("go-back");

    expect(await listed(alex)).toEqual(["Added Party by member"]);
    expect(await (await open(alex, address)).text()).toContain("The household went back on");

    await convert();
    expect(await (await open(alex, address)).text()).toContain("hasn’t switched");
  });
});
