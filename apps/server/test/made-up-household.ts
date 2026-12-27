import { runInDurableObject } from "cloudflare:test";
import { addDays, newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { BudgetDraftChangeKind } from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { expect, vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { fakeModels } from "../src/fake-models";
import { indexing } from "../src/search/background";
import { type ChangeInit, change, Device, itemCreate, jpeg, lineCreate, theStore } from "./device";
import { Account, work as letItWork, passTime } from "./google";
import { letIn, type SignedIn } from "./open-app";

const { SCHEDULE } = RepeatFrom;

const onABusyMachine = { timeout: 4_000 };

const weeksBefore = Date.UTC(2026, 10, 20, 8, 5);
const daysBefore = Date.UTC(2026, 10, 28, 10, 12);

const idOf = (number: number, tail: string) =>
  `01a221a3-e9${number.toString(16).padStart(2, "0")}-7${tail}`;

/** The ids of what the household holds, which the examples in the command's help name. */
export const ids = {
  home: idOf(0x80, "b1e-9a52-6f0c3d8e1b70"),
  presents: idOf(0x81, "4c7-8f13-a2d95b60e4c8"),
  oldFlat: idOf(0x82, "0f3-b6e8-19c47d2a5f06"),
  bins: idOf(0x83, "d28-a4b1-58e37c0f9d12"),
  party: idOf(0x84, "639-8c5d-e07b14f6a93e"),
  books: idOf(0x85, "a90-9e27-3b6df8c1504a"),
  dentist: idOf(0x86, "e4c-b07a-92f51d3e8c67"),
  trip: idOf(0x87, "517-8d9f-c4a80b2e76f3"),
  cake: idOf(0x88, "2bd-a6c3-7f19e5d04b8a"),
  scarf: idOf(0x89, "f06-9b84-0d3c6ea7f251"),
  milk: idOf(0x8a, "385-8e6b-b5f27a91d0c4"),
  salary: idOf(0x8b, "c9a-a15e-46d80f3b7e29"),
  rent: idOf(0x8c, "14e-8b72-f9a36c5d01e8"),
  card: idOf(0x8d, "7f1-9d06-2ce84b7fa539"),
  films: idOf(0x8e, "a63-b8c9-e10f5d72364b"),
  parcel: idOf(0x8f, "c16-a3f0-4d82e97b5c61"),
  heading: idOf(0x90, "05b-8a3f-d6c91e4b7f02"),
  bullet: idOf(0x91, "e87-9c10-4fb2a58d63e1"),
  playlist: idOf(0x92, "492-b7d4-81e6f03c9a5d"),
  picture: idOf(0x93, "db6-a2f8-5c097be41d36"),
  idea: idOf(0x94, "3ac-8f65-a7d2140ec98b"),
  paidFrom: idOf(0x95, "870-9b1c-30f6e8a5d247"),
  draft: idOf(0x97, "b25-8c07-6e94d1a3f50b"),
  statement: idOf(0x98, "f19-a5de-c8027b46e913"),
  shortDraft: idOf(0x99, "a47-b3e2-07d81f5c94a6"),
  read: idOf(0x9a, "e63-a1d8-4c0b95f72e16"),
  stretch: idOf(0x9b, "0b5-92fc-e8a61d3c7f04"),
  guitar: idOf(0x9c, "d19-b3a7-06f2e58c9b41"),
};

const idsInHelp = {
  sam: "019ae0f4-6c00-7a51-8d3e-2f9b61c07d44",
  alex: "019ae0f4-8a16-7e02-9b47-d15c3a80f6e9",
  inbox: "019ae0f4-6c03-70d8-a2f5-7be49c10d863",
  budget: "019ae0f4-6bfe-7946-8c31-e60a5f27b9d4",
  habits: "019ae0f4-6c05-7c2e-b1f8-93d06ae4715b",
  puzzle: "019ae0f4-6c06-7d15-9a83-b7c2e40f615d",
  firstPlan: "01a1f7fa-6b20-7c38-a19d-5e2b80f64c71",
  secondPlan: "01a221a3-ea04-70e9-8b56-d3f17c2a9e40",
  work: "c_188f0c4d7b2e95a6@group.calendar.google.com",
  football: "c_5a93e61b0d7c42f8@group.calendar.google.com",
};

/** The household the examples are about: Sam, whom the command acts for, and each id that the store
 *  gave, beside the one the examples have for it. */
export type MadeUp = { sam: SignedIn; given: readonly (readonly [real: string, inHelp: string])[] };

/** Fills the store with a household like the one the examples in the command's help are about, as
 *  it is at a moment, The test must have faked the clock. */
export async function fillHousehold(now: number): Promise<MadeUp> {
  vi.setSystemTime(weeksBefore);
  fakeGoogle.reset();
  const sam = await letIn({ subject: "sam", email: "housemate@example.com", name: "Sam" }, "es-ES");
  const alex = await letIn({ subject: "alex", email: "member@example.com", name: "Alex" }, "es-ES");
  const [sams, alexes] = [new Device(sam), new Device(alex)];
  await sams.sync();
  await fillSpaces(sams);
  await fillHabits(sams);
  await fillBudget(sams, alexes);
  passTime(indexing.settlesIn);
  await readPicturesBeforeNow();
  vi.setSystemTime(now);
  const [work, football] = await connectGoogle(sams);
  await settle(sams);
  vi.setSystemTime(now);
  const [firstPlan, secondPlan] = [...sams.versions.keys()].sort();
  const real = {
    ...{ sam, alex, firstPlan, secondPlan, work, football },
    inbox: sams.space(SpaceKind.INBOX),
    budget: sams.space(SpaceKind.BUDGET),
    habits: sams.space(SpaceKind.HABITS),
    puzzle: puzzleOf(sams),
  };
  return {
    sam: { memberId: sam, token: await theStore().startSession(sam) },
    given: Object.entries(idsInHelp).map(([name, inHelp]) => [
      real[name as keyof typeof real] ?? "",
      inHelp,
    ]),
  };
}

async function make(device: Device, ...changes: ChangeInit[]): Promise<void> {
  expect(await device.make(...changes)).toEqual(changes.map(() => null));
}

async function fillSpaces(sams: Device): Promise<void> {
  const { home, presents, oldFlat, party } = ids;
  const inbox = sams.space(SpaceKind.INBOX);
  const pictureId = newId();
  const picture = { pictureId, width: 1600, height: 1200 };
  await make(
    sams,
    change("spaceCreate", { spaceId: home, name: "Home", colour: "moss" }),
    change("spaceSetShared", { spaceId: home, shared: true }),
    change("spaceCreate", { spaceId: presents, name: "Presents", colour: "moss" }),
    change("spaceCreate", { spaceId: oldFlat, name: "Old flat", colour: "moss" }),
    change("spaceSetShared", { spaceId: oldFlat, shared: true }),
    change("spaceSetArchived", { spaceId: oldFlat, archived: true }),
    itemCreate(ids.bins, home, {
      ...{ title: "Take the bins out", task: true, position: "D" },
      when: { starts: "2026-12-08" },
      ...{ repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: SCHEDULE },
    }),
    itemCreate(ids.books, home, {
      ...{ title: "Return the library books", task: true, position: "F" },
      when: { starts: "2026-11-30" },
    }),
    itemCreate(party, home, {
      ...{ title: "Birthday party", position: "H" },
      when: { starts: "2026-12-05T19:00", ends: "2026-12-05T23:00" },
    }),
    itemCreate(ids.dentist, home, { title: "Dentist", when: { starts: "2026-12-02T16:30" } }),
    itemCreate(ids.trip, home, {
      title: "Skiing",
      when: { starts: "2026-12-26", ends: "2026-12-29" },
    }),
    lineCreate(ids.heading, party, "Food", { kind: LineKind.HEADING }),
    itemCreate(ids.cake, party, {
      ...{ title: "Order the cake", task: true, position: "h" },
      when: { starts: "2026-12-03" },
    }),
    lineCreate(ids.bullet, party, "Something **without nuts** for Alex", { kind: LineKind.BULLET }),
    lineCreate(ids.playlist, party, `Bring the [](item:${ids.scarf})`),
    lineCreate(ids.picture, party, "Last year’s cake", { kind: LineKind.PICTURE, picture }),
    itemCreate(ids.scarf, presents, { title: "Blue scarf" }),
    itemCreate(ids.milk, inbox, { title: "Buy milk", task: true, position: "D" }),
    itemCreate(ids.parcel, inbox, { title: "Post the parcel", task: true, position: "F" }),
    change("itemTick", { tickId: newId(), itemId: ids.parcel }),
  );
  const files = { picture: jpeg(1600, 1200, 480_000), thumbnail: jpeg(512, 384) };
  fakeModels.write(files.picture, "Happy birthday\nAlex");
  expect(await theStore().keepPicture(sams.memberId, { pictureId, ...files })).toBe("uploaded");
}

function puzzleOf(device: Device): string {
  return [...device.items.values()].find(({ habit }) => habit?.puzzle)?.id ?? "";
}

async function fillHabits(sams: Device): Promise<void> {
  const habits = sams.space(SpaceKind.HABITS);
  const today = "2026-12-02";
  const added = (id: string, title: string, colour: string, position: string) =>
    itemCreate(id, habits, { title, position, habit: { colour } });
  const done = (itemId: string, days: readonly string[]) =>
    days.map((occurrence) => change("itemTick", { tickId: newId(), itemId, occurrence, today }));
  const solved = (occurrence: string) => {
    const how = { squares: "012120201", slides: 4 };
    const value = { tickId: newId(), itemId: puzzleOf(sams), occurrence, today, solved: how };
    return change("itemTick", value);
  };
  const twelveDays = Array.from({ length: 12 }, (_, day) => addDays("2026-11-20", day));
  await make(
    sams,
    added(ids.read, "Read", "sage", "D"),
    added(ids.stretch, "Stretch", "teal", "H"),
    added(ids.guitar, "Guitar", "plum", "L"),
    ...done(ids.read, twelveDays),
    ...done(ids.stretch, ["2026-11-10", "2026-11-17", "2026-11-24", today]),
    ...done(ids.guitar, ["2026-11-02", "2026-11-05"]),
    ...["2026-11-30", "2026-12-01", today].map(solved),
    change("habitSetEnded", { itemId: ids.guitar, ended: true }),
  );
}

async function fillBudget(sams: Device, alexes: Device): Promise<void> {
  const budget = sams.space(SpaceKind.BUDGET);
  const monthly = { repeat: "FREQ=MONTHLY", repeatFrom: SCHEDULE };
  const planned = (
    id: string,
    title: string,
    kind: BudgetKind,
    amount: bigint,
    starts: string,
    task = false,
  ) =>
    itemCreate(id, budget, { title, task, ...monthly, when: { starts }, budget: { kind, amount } });
  const { EDIT, REMOVE } = BudgetDraftChangeKind;
  const drafted = (draftId: string, targetId: string, amount?: bigint) =>
    change("draftChange", {
      ...{ draftId, targetId, change: amount === undefined ? REMOVE : EDIT },
      target: { case: "item", value: amount === undefined ? {} : { amount } },
    });
  await make(
    sams,
    planned(ids.salary, "Pay", BudgetKind.INCOME, 2400_00n, "2026-12-31"),
    planned(ids.rent, "Rent", BudgetKind.EXPENSE, 950_00n, "2026-12-05", true),
    lineCreate(ids.paidFrom, ids.rent, "Paid from the shared account"),
    planned(ids.card, "Credit card", BudgetKind.DEBT, 150_00n, "2026-12-15"),
    planned(ids.films, "Films", BudgetKind.SUBSCRIPTION, 15_99n, "2026-12-20"),
    change("debtSetStatement", {
      ...{ statementId: ids.statement, itemId: ids.card },
      ...{ on: "2026-11-20", balance: 900_00n, rate: 1990 },
    }),
  );
  const [cheaperFilms, newRent] = [newId(), newId()];
  await make(
    sams,
    change("draftCreate", { draftId: cheaperFilms, name: "Films with ads" }),
    drafted(cheaperFilms, ids.films, 12_50n),
    change("draftApply", { draftId: cheaperFilms, today: "2026-11-20" }),
  );
  vi.setSystemTime(daysBefore);
  await make(
    alexes,
    change("draftCreate", { draftId: newRent, name: "The new rent" }),
    drafted(newRent, ids.rent, 980_00n),
    change("draftApply", { draftId: newRent, today: "2026-11-28" }),
    change("draftCreate", { draftId: ids.draft, name: "Pay the card off sooner" }),
    drafted(ids.draft, ids.card, 300_00n),
    drafted(ids.draft, ids.films),
    change("draftCreate", { draftId: ids.shortDraft, name: "Pay the card every week" }),
    change("draftChange", {
      ...{ draftId: ids.shortDraft, targetId: ids.card, change: EDIT },
      target: { case: "item", value: { amount: 40_00n, repeat: "FREQ=WEEKLY" } },
    }),
  );
}

async function connectGoogle(sams: Device): Promise<[work: string, football: string]> {
  const account = new Account(sams, "sam");
  const calendarId = fakeGoogle.addOtherCalendar("sam", "Work");
  const football = fakeGoogle.addOtherCalendar("sam", "Football", { busyOnly: true });
  fakeGoogle.addEvent(calendarId, {
    summary: "Review",
    start: { dateTime: "2026-12-02T10:00:00Z" },
    end: { dateTime: "2026-12-02T11:00:00Z" },
  });
  expect(await account.connect()).toBe("connected");
  await theStore().showOtherCalendar(sams.memberId, calendarId);
  return [calendarId, football];
}

async function readPicturesBeforeNow(): Promise<void> {
  await vi.waitFor(async () => {
    await letItWork();
    expect(
      await rowsOf("SELECT id FROM lines WHERE picture_id IS NOT NULL AND words IS NULL"),
    ).toEqual([]);
  }, onABusyMachine);
}

async function settle(sams: Device): Promise<void> {
  await vi.waitFor(async () => {
    await letItWork();
    await sams.sync();
    expect(sams.otherEvents.size).toBe(1);
    expect(await rowsOf("SELECT item_id FROM search_waiting")).toEqual([]);
  }, onABusyMachine);
}

const rowsOf = (query: string) =>
  runInDurableObject(theStore(), (_, { storage: { sql } }) => sql.exec(query).toArray());
