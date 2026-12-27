import { reset, runInDurableObject } from "cloudflare:test";
import { newId } from "@foyer/shared";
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
  theStore,
} from "./device";

const noThing = "There's no such item or line.";
const noMember = "There's no such member.";
const fixed = "The Inbox, the Budget and Habits can't change like other spaces.";
const minute = 60 * 1000;

let alex: Device;
let sam: Device;

beforeEach(async () => {
  alex = await join("Alex");
  sam = await join("Sam");
});

afterEach(async () => {
  await checkDevices();
  await reset();
});

const syncBoth = () => Promise.all([alex.sync(), sam.sync()]);

const share = (spaceId: string, shared = true) => change("spaceSetShared", { spaceId, shared });

describe("joining", () => {
  it("gives each member a colour, their own Inbox and Habits, and the Budget, and no other space", async () => {
    await syncBoth();

    const names = (device: Device) =>
      [...device.members.values()].map(({ name, colour }) => ({ name, colour }));
    const members = [
      { name: "Alex", colour: "blue" },
      { name: "Sam", colour: "orange" },
    ];
    expect(names(alex)).toEqual(expect.arrayContaining(members));
    expect(names(sam)).toEqual(names(alex));

    for (const device of [alex, sam]) {
      const spaces = [...device.items.values()].filter(({ space }) => space);
      expect(spaces).toHaveLength(3);
      for (const kind of [SpaceKind.INBOX, SpaceKind.HABITS] as const) {
        expect(device.items.get(device.space(kind))?.space).toMatchObject({
          shared: false,
          ownerId: device.memberId,
        });
      }
      expect(device.items.get(device.space(SpaceKind.BUDGET))?.space).toMatchObject({
        shared: true,
        ownerId: "",
      });
    }
    expect(alex.space(SpaceKind.BUDGET)).toBe(sam.space(SpaceKind.BUDGET));
    expect(alex.space(SpaceKind.INBOX)).not.toBe(sam.space(SpaceKind.INBOX));
  });

  it("only takes a new name from a member who's here already", async () => {
    await theStore().join({ id: alex.memberId, name: "Alexandra" });

    await syncBoth();
    expect(sam.members.get(alex.memberId)).toMatchObject({ name: "Alexandra", colour: "blue" });
    expect([...alex.items.values()].filter(({ space }) => space)).toHaveLength(3);
  });

  it("answers nobody who isn't a member", async () => {
    const id = newId();

    await runInDurableObject(theStore(), async (store) => {
      expect(() => store.pull(id, new Uint8Array())).toThrow(noMember);
      expect(() => store.picture(id, newId(), "picture")).toThrow(noMember);
      await expect(store.push(id, new Uint8Array())).rejects.toThrow(noMember);
      const upload = { pictureId: newId(), picture: new Uint8Array(), thumbnail: new Uint8Array() };
      await expect(store.keepPicture(id, upload)).rejects.toThrow(noMember);
    });
  });
});

describe("making a space", () => {
  it("is private to whoever made it, until they share it", async () => {
    const spaceId = newId();

    expect(
      await alex.make(change("spaceCreate", { spaceId, name: " Trips ", colour: "plum" })),
    ).toEqual([null]);

    await syncBoth();
    expect(alex.items.get(spaceId)).toMatchObject({
      title: "Trips",
      spaceId,
      parentId: "",
      space: {
        kind: SpaceKind.ORDINARY,
        ownerId: alex.memberId,
        shared: false,
        colour: "plum",
        archived: false,
        showDone: true,
      },
    });
    expect(sam.has(spaceId)).toBe(false);
  });

  it("numbers a name the member already sees, and only then", async () => {
    await makeSpace(alex, "Trips", false);
    const [again, others] = [newId(), newId()];

    await alex.make(change("spaceCreate", { spaceId: again, name: "trips", colour: "moss" }));
    await sam.make(change("spaceCreate", { spaceId: others, name: "Trips", colour: "moss" }));

    await syncBoth();
    expect(alex.items.get(again)?.title).toBe("trips 2");
    expect(sam.items.get(others)?.title).toBe("Trips");
  });

  it("needs a name, a colour Foyer has and a new id", async () => {
    const used = await makeSpace(alex, "Home");
    const make = (spaceId: string, name: string, colour: string) =>
      change("spaceCreate", { spaceId, name, colour });

    expect(
      await alex.make(
        make(newId(), " ", "moss"),
        make(newId(), "Trips", "neon"),
        make(used, "Trips", "moss"),
        make("trips", "Trips", "moss"),
      ),
    ).toEqual([
      "A space's name can't be blank.",
      "There's no such colour.",
      "An item or a line with this id already exists.",
      "A new item's or line's id must be a UUID version 7.",
    ]);
  });
});

describe("changing a space", () => {
  it("shows its name, colour, icon, and whether it's archived or shows done tasks to who sees it", async () => {
    const spaceId = await makeSpace(alex, "Home");

    expect(
      await sam.make(
        change("itemSetTitle", { itemId: spaceId, title: " The flat " }),
        change("spaceSetColour", { spaceId, colour: "plum" }),
        change("itemSetIcon", { itemId: spaceId, icon: "house" }),
        change("spaceSetShowDone", { spaceId, showDone: false }),
        change("spaceSetArchived", { spaceId, archived: true }),
      ),
    ).toEqual([null, null, null, null, null]);

    await alex.sync();
    expect(alex.items.get(spaceId)).toMatchObject({
      title: "The flat",
      icon: "house",
      space: { colour: "plum", showDone: false, archived: true },
    });
  });

  it("keeps the change to each value made last, whenever it arrives", async () => {
    const spaceId = await makeSpace(alex, "Home");
    const now = Date.now();

    await alex.makeAt(now - minute, change("spaceSetColour", { spaceId, colour: "plum" }));
    await sam.makeAt(now - 2 * minute, change("spaceSetColour", { spaceId, colour: "sage" }));
    await alex.makeAt(now - minute, change("itemSetIcon", { itemId: spaceId, icon: "house" }));
    await sam.makeAt(now - 2 * minute, change("itemSetIcon", { itemId: spaceId, icon: "tent" }));
    await sam.makeAt(now - 2 * minute, change("itemSetTitle", { itemId: spaceId, title: "Flat" }));

    await alex.sync();
    expect(alex.items.get(spaceId)).toMatchObject({
      title: "Flat",
      icon: "house",
      space: { colour: "plum" },
    });
  });

  it("starts without an icon, and goes back to none", async () => {
    const spaceId = await makeSpace(alex, "Garden");
    const setIcon = (icon: string) => change("itemSetIcon", { itemId: spaceId, icon });
    expect(alex.items.get(spaceId)?.icon).toBe("");

    expect(await alex.make(setIcon("flower-2"), setIcon("A flower"), setIcon(""))).toEqual([
      null,
      "An icon's name is made of lowercase letters, digits and hyphens.",
      null,
    ]);

    await sam.sync();
    expect(sam.items.get(spaceId)?.icon).toBe("");
  });

  it("can't take the name of another the member sees", async () => {
    const spaceId = await makeSpace(alex, "Home");
    await makeSpace(alex, "Trips", false);
    await sam.sync();
    const rename = change("itemSetTitle", { itemId: spaceId, title: "trips" });

    expect(await alex.make(rename)).toEqual(["Another space you see is called “Trips”."]);
    expect(await sam.make(rename)).toEqual([null]);
  });

  it("refuses any change to a private one from someone else, and to what's in one archived", async () => {
    const spaceId = await makeSpace(alex, "Trips", false);
    const inside = newId();
    await alex.make(
      lineCreate(inside, spaceId, "Lisbon"),
      change("spaceSetArchived", { spaceId, archived: true }),
    );
    const archived = "This space is archived. Restore it to change it.";

    expect(
      await sam.make(
        change("itemSetTitle", { itemId: spaceId, title: "Found" }),
        share(spaceId),
        change("spaceSetColour", { spaceId, colour: "sage" }),
        change("itemSetIcon", { itemId: spaceId, icon: "plane" }),
        change("spaceSetArchived", { spaceId, archived: false }),
        change("spaceSetShowDone", { spaceId, showDone: false }),
        change("spaceSetPosition", { spaceId, position: "V" }),
      ),
    ).toEqual(Array(7).fill(noThing));
    expect(
      await alex.make(
        lineCreate(newId(), spaceId, "Porto"),
        change("lineSetText", { lineId: inside, text: "Porto" }),
        change("delete", { id: inside }),
        change("itemSetIcon", { itemId: spaceId, icon: "plane" }),
        change("spaceSetArchived", { spaceId, archived: false }),
        change("lineSetText", { lineId: inside, text: "Porto" }),
      ),
    ).toEqual([archived, archived, archived, archived, null, null]);
  });

  it("keeps the rules of the Inbox, Habits and the Budget", async () => {
    const budget = alex.space(SpaceKind.BUDGET);
    const all = [alex.space(SpaceKind.INBOX), alex.space(SpaceKind.HABITS), budget];
    const each = (make: (spaceId: string) => ReturnType<typeof share>) => all.map(make);

    expect(
      await alex.make(
        ...each((itemId) => change("itemSetTitle", { itemId, title: "Mine" })),
        ...each((spaceId) => share(spaceId, spaceId !== budget)),
        ...each((spaceId) => change("spaceSetArchived", { spaceId, archived: true })),
        ...each((spaceId) => change("spaceSetShowDone", { spaceId, showDone: false })),
        ...each((spaceId) => change("spaceSetPosition", { spaceId, position: "V" })),
        ...each((itemId) => change("itemSetIcon", { itemId, icon: "house" })),
        ...each((spaceId) => change("spaceSetColour", { spaceId, colour: "plum" })),
      ),
    ).toEqual(Array(21).fill(fixed));
  });

  it("keeps each person's own order of spaces to them", async () => {
    const spaceId = await makeSpace(alex, "Home");
    await sam.sync();
    const at = (position: string) => change("spaceSetPosition", { spaceId, position });

    expect(await alex.make(at("V"), at("V0"))).toEqual([null, "That isn't a position."]);
    await alex.makeAt(Date.now() - minute, at("A"));
    await sam.make(at("k"));

    await syncBoth();
    expect([...alex.spacePositions.values()]).toMatchObject([{ spaceId, position: "V" }]);
    expect([...sam.spacePositions.values()]).toMatchObject([{ spaceId, position: "k" }]);
  });
});

describe("sharing a private space", () => {
  it("shows others everything in it, but what's deleted, and rewrites nothing inside", async () => {
    const spaceId = await makeSpace(alex, "Trips", false);
    const [trip, line, tickId, gone] = [newId(), newId(), newId(), newId()];
    await alex.make(
      itemCreate(trip, spaceId, { title: "Lisbon", task: true }),
      lineCreate(line, trip, "Book the train"),
      change("itemTick", { tickId, itemId: trip }),
      lineCreate(gone, spaceId, "A surprise"),
      change("delete", { id: gone }),
    );
    await syncBoth();
    expect(sam.has(spaceId)).toBe(false);
    const { cursor } = await alex.pull(0n);

    expect(await alex.make(share(spaceId))).toEqual([null]);

    const { rows } = await alex.pull(cursor);
    expect(rows.map(({ row }) => row.case === "item" && row.value.id)).toEqual([spaceId]);
    await sam.sync();
    expect(sam.items.get(spaceId)?.space?.shared).toBe(true);
    expect(sam.rowsOf(spaceId)).toEqual([trip]);
    expect(sam.rowsOf(trip)).toEqual([line]);
    expect(sam.ticks.has(tickId)).toBe(true);
    expect(sam.has(gone)).toBe(false);
    expect(JSON.stringify((await sam.pull(0n, spaceId)).rows, asText)).not.toContain(gone);
  });

  it("numbers its name when anyone has a space called the same, for everyone", async () => {
    const [mine, theirs] = [
      await makeSpace(alex, "Personal", false),
      await makeSpace(sam, "personal", false),
    ];

    expect(await alex.make(share(mine))).toEqual([null]);

    await syncBoth();
    for (const device of [alex, sam]) expect(device.items.get(mine)?.title).toBe("Personal 2");
    expect(sam.items.get(theirs)?.title).toBe("personal");

    await alex.make(share(mine, false), share(mine));
    await sam.make(share(theirs));
    await syncBoth();
    expect(alex.items.get(mine)?.title).toBe("Personal 2");
    expect(alex.items.get(theirs)?.title).toBe("personal");
  });

  it("gives a space's things only to members who see it", async () => {
    const spaceId = await makeSpace(alex, "Trips", false);
    await alex.make(lineCreate(newId(), spaceId, "Lisbon"));

    expect((await sam.pull(0n, spaceId)).rows).toEqual([]);
    expect((await alex.pull(0n, spaceId)).rows).toHaveLength(2);
  });

  it("is up to its owner, and never for an Inbox", async () => {
    const spaceId = await makeSpace(alex, "Home");

    expect(await sam.make(share(spaceId, false))).toEqual([
      "Only its owner can change who sees a space.",
    ]);
    expect(await alex.make(share(alex.space(SpaceKind.INBOX)))).toEqual([fixed]);
  });

  it("goes back only while the space holds nothing, and others lose sight of it", async () => {
    const spaceId = await makeSpace(alex, "Home");
    const line = newId();
    await sam.make(lineCreate(line, spaceId, "Milk"));
    await sam.sync();

    expect(await alex.make(share(spaceId, false))).toEqual([
      "A shared space that holds something can't be private again.",
    ]);
    await sam.make(change("delete", { id: line }));
    expect(await alex.make(share(spaceId, false))).toEqual([null]);

    await syncBoth();
    expect(alex.items.get(spaceId)?.space?.shared).toBe(false);
    expect(sam.has(spaceId)).toBe(false);

    const later = newId();
    await alex.make(lineCreate(later, spaceId, "Eggs"), share(spaceId));
    await sam.sync();
    expect(sam.rowsOf(spaceId)).toEqual([later]);
  });
});

function asText(_: string, value: unknown): unknown {
  return typeof value === "bigint" ? String(value) : value;
}
