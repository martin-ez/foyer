import { reset, runInDurableObject } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { type Document, LineKind, SpaceKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { ItemService } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import { LineService } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { SpaceService } from "@foyer/shared/gen/foyer/api/v1/space_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind as StoredLineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind as StoredSpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeModels } from "../../src/fake-models";
import { indexing } from "../../src/search/background";
import {
  type ChangeInit,
  change,
  Device,
  itemCreate,
  jpeg,
  lineCreate,
  makeSpace,
  theStore,
} from "../device";
import { passTime, work } from "../google";
import { type SignedIn, signIn } from "../open-app";
import { programOf, programWithoutKey, refusalOf } from "../programs";

const tuesday = Date.UTC(2054, 11, 22, 9);

let alex: SignedIn;
let sam: SignedIn;
let alexes: Device;
let sams: Device;
let home: string;
let presents: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: tuesday });
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
  alexes = new Device(alex.memberId);
  sams = new Device(sam.memberId);
  await Promise.all([alexes.sync(), sams.sync()]);
  home = await makeSpace(alexes, "Home");
  presents = await makeSpace(alexes, "Présents", false);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

async function make(device: Device, ...changes: ChangeInit[]): Promise<void> {
  expect(await device.make(...changes)).toEqual(changes.map(() => null));
}

async function open(member: SignedIn, id: string): Promise<Document | undefined> {
  return (await (await programOf(member, ItemService)).get({ id })).document;
}

const saidIn = (document: Document | undefined) =>
  document?.rows.map(({ row }) => (row.case === "item" ? row.value.title : row.value?.text));

describe("opening an item", () => {
  it("shows what it holds in order, each row with its id, and what it's in", async () => {
    const [trip, packing, heading] = [newId(), newId(), newId()];
    const [passports, tent] = [newId(), newId()];
    await make(
      alexes,
      itemCreate(trip, home, { title: "Trip", icon: "tent" }),
      itemCreate(packing, trip, { title: "Packing" }),
      lineCreate(heading, packing, "Documents", { kind: StoredLineKind.HEADING }),
      itemCreate(passports, packing, { title: "Passports", task: true }),
      lineCreate(tent, packing, "The **big** tent", { kind: StoredLineKind.BULLET }),
      change("itemTick", { tickId: newId(), itemId: passports }),
    );

    const document = await open(sam, packing);

    expect(document?.item).toMatchObject({
      title: "Packing",
      in: [
        { id: home, title: "Home" },
        { id: trip, title: "Trip" },
      ],
      shared: true,
      holdsMore: true,
    });
    expect(document?.rows).toMatchObject([
      { row: { value: { id: heading, kind: LineKind.HEADING, text: "Documents" } } },
      { row: { value: { id: passports, task: true, done: { by: "member" } } } },
      { row: { value: { id: tent, kind: LineKind.BULLET, text: "The **big** tent" } } },
    ]);
  });

  it("says when it is, how it repeats and what comes next", async () => {
    const [plants, party, cake] = [newId(), newId(), newId()];
    await make(
      alexes,
      itemCreate(plants, home, {
        title: "Water the plants",
        task: true,
        when: { starts: "2054-12-20" },
        repeat: "FREQ=DAILY;INTERVAL=3;UNTIL=20550301",
        repeatFrom: RepeatFrom.TICK,
      }),
      itemCreate(party, home, { title: "Party" }),
      itemCreate(cake, party, {
        title: "Order the cake",
        when: { starts: "2054-12-23T17:00", timeZone: "America/New_York" },
      }),
    );

    expect((await open(alex, plants))?.item).toMatchObject({
      when: { starts: "2054-12-20", timeZone: "" },
      late: true,
      occurrence: "2054-12-20",
      repeat: { words: expect.stringContaining("until 2055-03-01"), afterTick: true },
    });
    const when = { starts: "2054-12-23T23:00", timeZone: "America/New_York" };
    const opened = await open(alex, party);
    expect(opened?.rows).toMatchObject([{ row: { value: { title: "Order the cake", when } } }]);
    expect(opened?.comingUp).toEqual([]);
  });

  it("names what it links to and what links to it, but for what the member can't see", async () => {
    const [ring, party] = [newId(), newId()];
    await make(
      alexes,
      itemCreate(ring, presents, { title: "Ring" }),
      itemCreate(party, home, { title: "Party" }),
      lineCreate(newId(), party, `Bring the [](item:${ring}), not the [](item:${newId()})`),
      lineCreate(newId(), ring, `For the [](item:${party})`),
    );

    expect(saidIn(await open(alex, party))).toEqual([
      `Bring the [Ring](item:${ring}), not the Something private`,
    ]);
    expect((await open(alex, party))?.mentionedIn).toMatchObject([{ title: "Ring" }]);

    const seenBySam = await open(sam, party);
    expect(saidIn(seenBySam)).toEqual(["Bring the Something private, not the Something private"]);
    expect(seenBySam?.mentionedIn).toEqual([]);
  });

  it("answers for what's private as for what never was, or was deleted", async () => {
    const [ring, deleted, line] = [newId(), newId(), newId()];
    await make(
      alexes,
      itemCreate(ring, presents, { title: "Ring" }),
      lineCreate(line, ring, "Size 12"),
      itemCreate(deleted, home, { title: "Gone" }),
      change("delete", { id: deleted }),
    );
    const items = await programOf(sam, ItemService);

    for (const id of [ring, line, presents, deleted, newId()]) {
      expect(await refusalOf(items.get({ id }))).toEqual({
        code: Code.NotFound,
        message: `Nothing you can see has the id “${id}”.`,
      });
    }
  });

  it("says which document a line is in, and that the Budget opens another way", async () => {
    const [party, line] = [newId(), newId()];
    await make(
      alexes,
      itemCreate(party, home, { title: "Party" }),
      lineCreate(line, party, "Cake"),
    );
    const items = await programOf(sam, ItemService);

    expect(await refusalOf(items.get({ id: line }))).toEqual({
      code: Code.NotFound,
      message: `This is the id of a line in “Party”, whose own id is ${party}.`,
    });
    const budget = sams.space(StoredSpaceKind.BUDGET);
    expect((await refusalOf(items.get({ id: budget })))?.code).toBe(Code.FailedPrecondition);
  });

  it("reads little of a household with a lot in it", async () => {
    const party = newId();
    const others = Array.from({ length: 300 }, () => lineCreate(newId(), home, "Another line"));
    await make(alexes, itemCreate(party, home, { title: "Party" }), ...others);
    const items = await programOf(sam, ItemService);
    const rowsReadIn = () =>
      runInDurableObject(theStore(), (store) => store.ownUse().connections.read);

    const before = await rowsReadIn();
    await items.get({ id: party });

    expect((await rowsReadIn()) - before).toBeLessThan(100);
  });
});

describe("spaces", () => {
  const namesOf = async (member: SignedIn, archived = false) => {
    const { spaces } = await (await programOf(member, SpaceService)).list({ archived });
    return spaces.map(({ title }) => title);
  };

  it("are listed in the member's order, between their Inbox and the Budget", async () => {
    const garden = await makeSpace(alexes, "Garden");
    await make(alexes, change("spaceSetArchived", { spaceId: garden, archived: true }));

    expect(await namesOf(alex)).toEqual(["Inbox", "Home", "Présents", "Budget"]);
    expect(await namesOf(sam)).toEqual(["Inbox", "Home", "Budget"]);
    expect(await namesOf(sam, true)).toEqual(["Garden"]);
  });

  it("open by name, capitals and accents aside, or by id, and only for who sees them", async () => {
    const mine = await programOf(alex, SpaceService);
    const theirs = await programOf(sam, SpaceService);

    for (const space of ["Présents", " presents ", presents]) {
      expect((await mine.get({ space })).document?.item).toMatchObject({
        id: presents,
        shared: false,
        space: { kind: SpaceKind.ORDINARY, colour: "moss" },
      });
      expect((await refusalOf(theirs.get({ space })))?.code).toBe(Code.NotFound);
    }
    expect((await refusalOf(mine.get({ space: "" })))?.code).toBe(Code.InvalidArgument);
    expect((await refusalOf(mine.get({ space: "budget" })))?.code).toBe(Code.FailedPrecondition);
  });

  it("open each member's own Inbox", async () => {
    await make(
      alexes,
      itemCreate(newId(), alexes.space(StoredSpaceKind.INBOX), { title: "Alex’s" }),
    );
    const inboxOf = async (member: SignedIn) =>
      (await (await programOf(member, SpaceService)).get({ space: "inbox" })).document;

    expect(saidIn(await inboxOf(alex))).toEqual(["Alex’s"]);
    expect(saidIn(await inboxOf(sam))).toEqual([]);
  });

  it("leave out the done tasks they hide, unless asked for them", async () => {
    const [bins, milk] = [newId(), newId()];
    await make(
      alexes,
      itemCreate(bins, home, { title: "Bins", task: true }),
      itemCreate(milk, home, { title: "Milk", task: true }),
      change("spaceSetShowDone", { spaceId: home, showDone: false }),
      change("itemTick", { tickId: newId(), itemId: bins }),
    );
    passTime(2 * 24 * 60 * 60_000);
    const spaces = await programOf(sam, SpaceService);

    const { document } = await spaces.get({ space: "Home" });
    expect(saidIn(document)).toEqual(["Milk"]);
    expect(document?.doneLeftOut).toBe(1);

    const all = await spaces.get({ space: "Home", withDone: true });
    expect(saidIn(all.document)).toEqual(["Bins", "Milk"]);
    expect(all.document?.doneLeftOut).toBe(0);
  });

  it("leave out the Inbox's done tasks always, unless asked for them", async () => {
    const [stamps, jumper] = [newId(), newId()];
    const inbox = alexes.space(StoredSpaceKind.INBOX);
    await make(
      alexes,
      itemCreate(stamps, inbox, { title: "Stamps", task: true }),
      itemCreate(jumper, inbox, { title: "Jumper", task: true }),
      change("itemTick", { tickId: newId(), itemId: stamps }),
    );
    const spaces = await programOf(alex, SpaceService);

    const { document } = await spaces.get({ space: "inbox" });
    expect(saidIn(document)).toEqual(["Jumper"]);
    expect(document).toMatchObject({ doneLeftOut: 1, item: { space: { hidesDone: true } } });

    const all = await spaces.get({ space: "inbox", withDone: true });
    expect(saidIn(all.document)).toEqual(["Stamps", "Jumper"]);
  });
});

describe("searching", () => {
  const titlesFound = async (member: SignedIn, words: string, limit = 0) => {
    const { results, more } = await (await programOf(member, ItemService)).search({ words, limit });
    return { titles: results.map(({ item }) => item?.title), more };
  };

  async function settle(): Promise<void> {
    passTime(indexing.settlesIn);
    await work();
  }

  it("finds words in titles and lines, only where the member sees them", async () => {
    const [ring, party, line] = [newId(), newId(), newId()];
    await make(
      alexes,
      itemCreate(ring, presents, { title: "Saxophone for Sam" }),
      itemCreate(party, home, { title: "Party" }),
      lineCreate(line, party, `Who plays the saxophone? [](item:${ring})`),
    );
    await settle();

    expect((await titlesFound(alex, "saxophone")).titles.sort()).toEqual([
      "Party",
      "Saxophone for Sam",
    ]);
    const { results } = await (await programOf(sam, ItemService)).search({ words: "saxophone" });
    expect(results).toMatchObject([
      {
        item: { id: party },
        line: { id: line, text: "Who plays the saxophone? Something private" },
      },
    ]);
  });

  it("returns as many as asked for, and says when there are more", async () => {
    const titles = Array.from({ length: 12 }, (_, index) => `Saxophone lesson ${index + 1}`);
    await make(alexes, ...titles.map((title) => itemCreate(newId(), home, { title })));
    await settle();

    const usual = await titlesFound(sam, "saxophone");
    expect([usual.titles.length, usual.more]).toEqual([10, true]);
    const all = await titlesFound(sam, "saxophone", 12);
    expect([all.titles.length, all.more]).toEqual([12, false]);
  });

  it("goes by what the words mean, or says that it only went by the words", async () => {
    await make(alexes, itemCreate(newId(), home, { title: "The kitten" }));
    await settle();
    const found = async () => {
      const { results, wordsOnly } = await (await programOf(sam, ItemService)).search({
        words: "gato",
      });
      return { titles: results.map(({ item }) => item?.title), wordsOnly };
    };

    expect(await found()).toEqual({ titles: ["The kitten"], wordsOnly: false });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(fakeModels, "run").mockRejectedValue(new Error("4006: nothing left for today"));
    expect(await found()).toEqual({ titles: [], wordsOnly: true });
  });

  it.each([
    ["one letter", { words: "s" }],
    ["more than it can return", { words: "sax", limit: 51 }],
    ["fewer than none", { words: "sax", limit: -1 }],
  ])("refuses %s", async (_, asked) => {
    const refused = await refusalOf((await programOf(sam, ItemService)).search(asked));
    expect(refused?.code).toBe(Code.InvalidArgument);
  });
});

describe("a picture", () => {
  const file = jpeg(1600, 1200, 400);

  async function addPicture(parentId: string, { isUploaded = true } = {}): Promise<string> {
    const [lineId, pictureId] = [newId(), newId()];
    const picture = { pictureId, width: 1600, height: 1200 };
    await make(
      alexes,
      lineCreate(lineId, parentId, "Us", { kind: StoredLineKind.PICTURE, picture }),
    );
    if (isUploaded) {
      const files = { picture: file, thumbnail: jpeg(512, 384) };
      expect(await theStore().keepPicture(alex.memberId, { pictureId, ...files })).toBe("uploaded");
    }
    return lineId;
  }

  it("is given to who sees its line", async () => {
    const lineId = await addPicture(home);
    const { line, jpeg: given } = await (await programOf(sam, LineService)).getPicture({ lineId });

    expect(line).toMatchObject({ id: lineId, text: "Us", picture: { width: 1600, height: 1200 } });
    expect(given).toEqual(file);
  });

  it("comes with the words written in it, once Foyer has read them", async () => {
    fakeModels.write(file, "BAKERY\nTotal 12.50");
    await addPicture(home);
    const wordsRead = async () =>
      (await open(sam, home))?.rows.map(({ row }) =>
        row.case === "line" ? row.value.picture?.words : undefined,
      );
    expect(await wordsRead()).toEqual([""]);

    passTime(indexing.settlesIn);
    await work();
    expect(await wordsRead()).toEqual(["BAKERY\nTotal 12.50"]);
  });

  it("is refused where there's none, or none the member sees", async () => {
    const [words, party] = [newId(), newId()];
    await make(alexes, lineCreate(words, home, "Words"), itemCreate(party, home));
    const lines = await programOf(sam, LineService);
    const codeFor = async (lineId: string) => (await refusalOf(lines.getPicture({ lineId })))?.code;

    expect(await codeFor(await addPicture(presents))).toBe(Code.NotFound);
    expect(await codeFor(newId())).toBe(Code.NotFound);
    expect(await codeFor(party)).toBe(Code.NotFound);
    expect(await codeFor(words)).toBe(Code.FailedPrecondition);
    expect(await codeFor(await addPicture(home, { isUploaded: false }))).toBe(
      Code.FailedPrecondition,
    );
  });
});

it("answers nobody without a key", async () => {
  const calls = [
    programWithoutKey(ItemService).get({ id: home }),
    programWithoutKey(ItemService).search({ words: "home" }),
    programWithoutKey(SpaceService).list({}),
    programWithoutKey(LineService).getPicture({ lineId: newId() }),
  ];
  const refused = await Promise.all(calls.map(refusalOf));
  expect(refused.every((why) => why?.code === Code.Unauthenticated)).toBe(true);
});

it("shows a budget item with what it's for", async () => {
  const rent = newId();
  await make(
    alexes,
    itemCreate(rent, alexes.space(StoredSpaceKind.BUDGET), {
      title: "Rent",
      when: { starts: "2055-01-15" },
      repeat: "FREQ=MONTHLY",
      repeatFrom: RepeatFrom.SCHEDULE,
      budget: { kind: BudgetKind.EXPENSE, amount: 900_00n },
    }),
    lineCreate(newId(), rent, "Goes to the landlord"),
  );

  const document = await open(sam, rent);

  expect(document?.item).toMatchObject({
    in: [{ title: "Budget" }],
    budget: { amount: "900", monthly: "900", byHand: false },
  });
  expect(saidIn(document)).toEqual(["Goes to the landlord"]);
});
