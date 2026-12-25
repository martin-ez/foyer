import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import {
  type Budget,
  type BudgetRow,
  BudgetService,
  DraftMark,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { BudgetKind as StoredBudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { BudgetDraftChangeKind } from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind as StoredLineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind as StoredSpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ChangeInit, change, Device, itemCreate, lineCreate, makeSpace } from "../device";
import { type SignedIn, signIn } from "../open-app";
import { programOf, programWithoutKey, refusalOf } from "../programs";

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;

const tuesday = Date.UTC(2054, 11, 22, 9);

let sam: SignedIn;
let alexes: Device;
let budgetId: string;
let salary: string;
let rent: string;
let card: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: tuesday });
  const alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
  alexes = new Device(alex.memberId);
  await alexes.sync();
  budgetId = alexes.space(StoredSpaceKind.BUDGET);
  [salary, rent, card] = [newId(), newId(), newId()];
  await make(
    planned(salary, "Salary", StoredBudgetKind.INCOME, 3000_00n),
    heading("Flat", StoredBudgetKind.EXPENSE),
    planned(rent, "Rent", StoredBudgetKind.EXPENSE, 900_50n, { task: true }),
    planned(newId(), "Insurance", StoredBudgetKind.EXPENSE, 120_00n, { repeat: "FREQ=YEARLY" }),
    planned(card, "Credit card", StoredBudgetKind.DEBT, 200_00n),
    lineCreate(newId(), rent, "Goes to the landlord"),
    owed("2054-11-30", 1500_00n, 1990),
    owed("2054-12-10", 1000_00n),
  );
});

afterEach(async () => {
  vi.useRealTimers();
  await reset();
});

async function make(...changes: ChangeInit[]): Promise<void> {
  expect(await alexes.make(...changes)).toEqual(changes.map(() => null));
}

function planned(
  id: string,
  title: string,
  kind: StoredBudgetKind,
  amount: bigint,
  { repeat = "FREQ=MONTHLY", task = false } = {},
): ChangeInit {
  return itemCreate(id, budgetId, {
    ...{ title, task, repeat },
    repeatFrom: RepeatFrom.SCHEDULE,
    when: { starts: "2055-01-15" },
    budget: { kind, amount },
  });
}

const heading = (text: string, budgetKind: StoredBudgetKind) =>
  lineCreate(newId(), budgetId, text, { kind: StoredLineKind.HEADING, budgetKind });

const owed = (on: string, balance: bigint, rate?: number) =>
  change("debtSetStatement", { statementId: newId(), itemId: card, on, balance, rate });

const budget = () => programOf(sam, BudgetService);

const nameOf = ({ row }: BudgetRow) => (row.case === "item" ? row.value.title : row.value?.text);

const monthlyIn = (read: Budget | undefined) =>
  read?.sections
    .filter(({ rows }) => rows.length > 0)
    .map(({ kind, monthly, rows }) => [
      BudgetKind[kind],
      monthly,
      Object.fromEntries(rows.map((row) => [nameOf(row), row.monthly])),
    ]);

async function draftOf(name: string): Promise<string> {
  const [draftId, streaming] = [newId(), newId()];
  const { SUBSCRIPTION } = StoredBudgetKind;
  await make(
    change("draftCreate", { draftId, name }),
    change("draftChange", {
      ...{ draftId, targetId: rent, change: EDIT },
      target: { case: "item", value: { amount: 1000_00n } },
    }),
    change("draftChange", {
      ...{ draftId, targetId: card, change: REMOVE },
      target: { case: "item", value: {} },
    }),
    change("draftChange", {
      ...{ draftId, targetId: streaming, change: ADD },
      target: {
        case: "item",
        value: {
          ...{ title: "Films", kind: SUBSCRIPTION, amount: 10_00n, task: false },
          ...{ repeat: "FREQ=MONTHLY", due: "2055-01-01", position: "V" },
        },
      },
    }),
    change("draftChange", {
      ...{ draftId, targetId: newId(), change: ADD },
      target: {
        case: "line",
        value: {
          ...{ kind: StoredLineKind.TEXT, text: "Everyone shares it", position: "V" },
          parentId: streaming,
        },
      },
    }),
  );
  return draftId;
}

describe("the plan", () => {
  it("has each kind with its sums, and what each comes to in a month", async () => {
    const { budget: read, draft } = await (await budget()).get({});

    expect(read).toMatchObject({
      on: "2054-12-22",
      sums: { income: "3000", out: "1110.50", left: "1889.50" },
    });
    expect(monthlyIn(read)).toEqual([
      ["INCOME", "3000", { Salary: "3000" }],
      ["EXPENSE", "910.50", { Flat: "910.50", Rent: "900.50", Insurance: "10" }],
      ["DEBT", "200", { "Credit card": "200" }],
    ]);
    expect(draft).toBeUndefined();
  });

  it("opens one kind, with the sums of all of them", async () => {
    const { budget: read } = await (await budget()).get({ kind: BudgetKind.EXPENSE });

    expect(read?.sections.map(({ kind }) => kind)).toEqual([BudgetKind.EXPENSE]);
    expect(read?.sums?.income).toBe("3000");
    expect(read?.sections[0]?.rows[1]?.row.value).toMatchObject({
      id: rent,
      when: { starts: "2055-01-15" },
      holdsMore: true,
      budget: { amount: "900.50", byHand: true },
    });
  });
});

describe("what's due between two days", () => {
  const due = async (asked: Parameters<Awaited<ReturnType<typeof budget>>["listDue"]>[0]) => {
    const { dates, ...rest } = await (await budget()).listDue(asked);
    return { ...rest, on: dates.map(({ item }) => [item?.when?.starts, item?.title]), dates };
  };

  it("is what goes out in the next two weeks, each time it does", async () => {
    await make(
      itemCreate(newId(), budgetId, {
        ...{ title: "Cleaning", task: true, repeat: "FREQ=WEEKLY" },
        repeatFrom: RepeatFrom.SCHEDULE,
        when: { starts: "2054-12-21" },
        budget: { kind: StoredBudgetKind.EXPENSE, amount: 40_50n },
      }),
    );

    expect(await due({})).toMatchObject({
      ...{ from: "2054-12-22", to: "2055-01-05", sum: "81" },
      on: [
        ["2054-12-28", "Cleaning"],
        ["2055-01-04", "Cleaning"],
      ],
    });
    const { dates } = await due({ from: "2054-12-21", to: "2054-12-22" });
    expect(dates).toMatchObject([{ item: { late: true, budget: { byHand: true } } }]);
  });

  it("is what the plan has, whatever a draft changes, from one day to the other", async () => {
    await draftOf("Without the card");

    expect(await due({ from: "2055-01-01", to: "2055-01-31" })).toMatchObject({
      on: [
        ["2055-01-15", "Rent"],
        ["2055-01-15", "Insurance"],
        ["2055-01-15", "Credit card"],
      ],
      sum: "1220.50",
    });
  });

  it("has a tick once it's paid", async () => {
    const occurrence = "2055-01-15";
    await make(
      change("itemTick", { tickId: newId(), itemId: rent, occurrence, today: "2054-12-22" }),
    );

    const { on, dates } = await due({
      ...{ from: "2055-01-01", to: "2055-02-20" },
      kind: BudgetKind.EXPENSE,
    });

    expect(on.filter(([, title]) => title === "Rent")).toEqual([
      ["2055-01-15", "Rent"],
      ["2055-02-15", "Rent"],
    ]);
    expect(dates.map(({ item }) => item?.done?.by)).toEqual(["member", undefined, undefined]);
  });

  it("is of one kind when that's asked for", async () => {
    expect(await due({ from: "2055-01-10", kind: BudgetKind.INCOME })).toMatchObject({
      ...{ on: [["2055-01-15", "Salary"]], sum: "3000", to: "2055-01-24" },
    });
    expect((await due({ from: "2055-01-10", kind: BudgetKind.BUDGET })).on).toEqual([]);
  });

  it("marks a debt that's paid off, which it keeps while it's paid by hand", async () => {
    await make(change("itemSetTask", { itemId: card, task: true }));

    const { dates, sum } = await due({
      ...{ from: "2055-05-01", to: "2055-07-31" },
      kind: BudgetKind.DEBT,
    });

    expect(dates.at(-1)).toMatchObject({ paidOff: true, item: { budget: { amount: "200" } } });
    expect(Number(sum)).toBe(200 * dates.filter(({ paidOff }) => !paidOff).length);
  });

  it("takes only days, in order, and up to a year of them", async () => {
    const refusalFor = async (from: string, to: string) =>
      refusalOf((await budget()).listDue({ from, to }));

    for (const [from, to] of [
      ["tomorrow", ""],
      ["", "2055-02-30"],
      ["2055-01-02", "2055-01-01"],
      ["2055-01-01", "2056-01-02"],
    ] as const) {
      expect((await refusalFor(from, to))?.code).toBe(Code.InvalidArgument);
    }
    expect(await refusalFor("2055-01-01", "2056-01-01")).toBeNull();
  });
});

describe("a debt", () => {
  it("lists its statements, the latest first, with what it still owes", async () => {
    const { debt, statements } = await (await budget()).listStatements({ itemId: card });

    expect(debt?.budget?.debt).toMatchObject({
      owed: "816.58",
      rate: "19.9",
      statementOn: "2054-12-10",
      paidOffIn: expect.stringMatching(/^2055-\d{2}$/),
      neverPaidOff: false,
    });
    expect(statements).toMatchObject([
      { on: "2054-12-10", balance: "1000", rate: "", setBy: "member" },
      { on: "2054-11-30", balance: "1500", rate: "19.9", setBy: "member" },
    ]);
  });

  it("is the only thing with statements, and only for who sees it", async () => {
    const presents = await makeSpace(alexes, "Presents", false);
    const ring = newId();
    await make(itemCreate(ring, presents, { title: "Ring" }));
    const codeFor = async (itemId: string) =>
      (await refusalOf((await budget()).listStatements({ itemId })))?.code;

    expect(await codeFor(rent)).toBe(Code.FailedPrecondition);
    expect(await codeFor(ring)).toBe(Code.NotFound);
    expect(await codeFor(newId())).toBe(Code.NotFound);
  });
});

describe("a draft", () => {
  it("is listed while it's open, with how much it changes", async () => {
    const draftId = await draftOf("Without the card");
    const program = await budget();

    expect((await program.listDrafts({})).drafts).toMatchObject([
      { id: draftId, name: "Without the card", madeBy: "member", changes: 3, dropped: 0 },
    ]);

    await make(change("draftDiscard", { draftId }));
    expect((await program.listDrafts({})).drafts).toEqual([]);
    expect((await refusalOf(program.getDraft({ id: draftId })))?.code).toBe(Code.NotFound);
    expect((await refusalOf(program.get({ draftId })))?.code).toBe(Code.NotFound);
  });

  it("is laid over the plan, beside what's planned", async () => {
    const draftId = await draftOf("Without the card");

    const { budget: read, draft, planned: before } = await (await budget()).get({ draftId });

    expect(draft?.name).toBe("Without the card");
    expect(before).toMatchObject({ out: "1110.50" });
    expect(read?.sums).toMatchObject({ out: "1020", left: "1980" });
    const marks = read?.sections.flatMap(({ rows }) =>
      rows.map((row) => [nameOf(row), row.mark, row.monthly]),
    );
    expect(marks).toEqual([
      ["Salary", DraftMark.UNSPECIFIED, "3000"],
      ["Flat", DraftMark.UNSPECIFIED, "1010"],
      ["Rent", DraftMark.CHANGED, "1000"],
      ["Insurance", DraftMark.UNSPECIFIED, "10"],
      ["Credit card", DraftMark.REMOVED, "0"],
      ["Films", DraftMark.ADDED, "10"],
    ]);
  });

  it("says what it changes, from what to what", async () => {
    const draftId = await draftOf("Without the card");

    const { sums, planned: before, changes } = await (await budget()).getDraft({ id: draftId });

    expect([sums?.left, before?.left]).toEqual(["1980", "1889.50"]);
    expect(changes).toMatchObject([
      {
        mark: DraftMark.CHANGED,
        now: { row: { value: { title: "Rent", budget: { amount: "1000" } } } },
        planned: { row: { value: { title: "Rent", budget: { amount: "900.50" } } } },
      },
      { mark: DraftMark.REMOVED, now: { row: { value: { title: "Credit card" } } } },
      {
        mark: DraftMark.ADDED,
        now: { row: { value: { title: "Films" } } },
        lines: [{ text: "Everyone shares it" }],
      },
    ]);
  });
});

describe("an earlier plan", () => {
  it("is kept as it was when a draft took its place", async () => {
    const draftId = await draftOf("Without the card");
    await make(change("draftApply", { draftId, today: "2054-12-22" }));
    const program = await budget();

    const { plans } = await program.listPlans({});
    expect(plans).toMatchObject([{ untilDraft: "Without the card", changedBy: "member" }]);

    const { plan, budget: before } = await program.getPlan({ id: plans[0]?.id });
    expect(plan?.id).toBe(plans[0]?.id);
    expect(before?.sums).toMatchObject({ income: "3000", out: "1110.50" });
    expect(monthlyIn(before)?.map(([kind]) => kind)).toEqual(["INCOME", "EXPENSE", "DEBT"]);
    expect((await program.get({})).budget?.sums?.out).toBe("1020");
  });

  it("isn't found when there never was one", async () => {
    const refused = await refusalOf((await budget()).getPlan({ id: newId() }));
    expect(refused?.code).toBe(Code.NotFound);
  });
});

it("answers nobody without a key", async () => {
  const program = programWithoutKey(BudgetService);
  const calls = [
    program.get({}),
    program.listDue({}),
    program.listStatements({ itemId: card }),
    program.listDrafts({}),
    program.getDraft({ id: newId() }),
    program.listPlans({}),
    program.getPlan({ id: newId() }),
  ];
  const refused = await Promise.all(calls.map(refusalOf));
  expect(refused.every((why) => why?.code === Code.Unauthenticated)).toBe(true);
});
