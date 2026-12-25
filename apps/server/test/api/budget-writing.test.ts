import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { amountDecimal, type BudgetReading, layDraft, newId, readBudget } from "@foyer/shared";
import {
  type BudgetNow,
  BudgetOften,
  type BudgetRow,
  DraftMark,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change, itemCreate, lineCreate } from "../device";
import { refusalOf } from "../programs";
import {
  type Household,
  make,
  type Program,
  pass,
  startHousehold,
  undoLast,
} from "./program-writing";

const { INCOME, EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

let household: Household;
let program: Program;
let budget: Program["budget"];

beforeEach(async () => {
  household = await startHousehold();
  program = household.program;
  budget = program.budget;
});

afterEach(async () => {
  vi.useRealTimers();
  await reset();
});

type Added = Parameters<Program["budget"]["add"]>[0];

async function added(asked: Added): Promise<string> {
  const { row } = await budget.add(asked);
  pass(1000);
  return row?.row.value?.id ?? "";
}

const wordsOf = ({ row }: BudgetRow) =>
  row.case === "item" ? row.value.title : (row.value?.text ?? "");

async function namesIn(kind: BudgetKind, draftId = ""): Promise<string[]> {
  const read = await budget.get({ kind, draftId });
  return (read.budget?.sections ?? []).flatMap(({ rows }) => rows).map(wordsOf);
}

const plan = async () => (await budget.get({})).budget;

const sumsIn = (now: BudgetNow | undefined) => {
  const { income, out, left } = now?.sums ?? {};
  return { income, out, left };
};

describe("adding to the Budget", () => {
  it("adds an item as the app does: monthly, from the next first of a month", async () => {
    const {
      action,
      row,
      budget: now,
    } = await budget.add({
      ...{ name: "Rent", kind: EXPENSE, amount: "900.50" },
    });

    expect(action?.what).toBe("Added “Rent” to the Budget");
    expect(row).toMatchObject({
      monthly: "900.50",
      row: {
        value: {
          title: "Rent",
          when: { starts: "2055-01-01" },
          repeat: { rule: "FREQ=MONTHLY" },
          budget: { kind: EXPENSE, amount: "900.50", byHand: false },
        },
      },
    });
    expect(sumsIn(now)).toEqual({ income: "0", out: "900.50", left: "-900.50" });
    expect(now?.draft).toBeUndefined();
  });

  it("takes how often it comes, when it's due and who pays it", async () => {
    const { row } = await budget.add({
      ...{ name: "Cleaner", kind: EXPENSE, amount: "40", byHand: true },
      ...{ often: BudgetOften.WEEKLY, due: "2054-12-18" },
    });
    expect(row?.row.value).toMatchObject({
      task: true,
      when: { starts: "2054-12-25" },
      repeat: { rule: "FREQ=WEEKLY" },
      budget: { byHand: true, monthly: "173.33" },
    });
    expect(row?.monthly).toBe("173.33");
  });

  it("puts it after the last item under no heading, or beside another", async () => {
    await added({ name: "Food", kind: EXPENSE });
    const home = await added({ name: "Home", kind: EXPENSE, heading: true });
    await added({ name: "Phone", kind: EXPENSE });
    await added({ name: "Rent", beside: { case: "after", value: home } });
    await added({ name: "Gas", beside: { case: "before", value: home } });
    expect(await namesIn(EXPENSE)).toEqual(["Food", "Phone", "Gas", "Home", "Rent"]);

    const { budget: read } = await budget.get({ kind: EXPENSE });
    expect(read?.sections[0]?.rows[3]).toMatchObject({ row: { case: "heading" } });
  });

  it("refuses what the Budget can't hold", async () => {
    const salary = await added({ name: "Salary", kind: INCOME });
    const refused: [Added, Code][] = [
      [{ name: "Rent" }, Code.InvalidArgument],
      [{ name: "", kind: EXPENSE }, Code.InvalidArgument],
      [{ name: "Rent", kind: EXPENSE, amount: "lots" }, Code.InvalidArgument],
      [{ name: "Rent", kind: EXPENSE, amount: "9.999" }, Code.InvalidArgument],
      [{ name: "Rent", kind: EXPENSE, due: "soon" }, Code.InvalidArgument],
      [{ name: "Rent", kind: EXPENSE, often: 9 as BudgetOften }, Code.InvalidArgument],
      [
        { name: "Rent", kind: EXPENSE, beside: { case: "after", value: salary } },
        Code.InvalidArgument,
      ],
      [{ name: "Rent", beside: { case: "after", value: newId() } }, Code.NotFound],
      [{ name: "Rent", kind: EXPENSE, draftId: newId() }, Code.NotFound],
      [{ name: "Home", kind: EXPENSE, heading: true, amount: "9" }, Code.FailedPrecondition],
      [{ name: "Salary", kind: INCOME, byHand: true }, Code.FailedPrecondition],
      [{ name: "Food", kind: BUDGET, due: "2055-01-01" }, Code.FailedPrecondition],
      [{ name: "Food", kind: BUDGET, often: BudgetOften.WEEKLY }, Code.FailedPrecondition],
    ];
    for (const [asked, code] of refused) {
      expect((await refusalOf(budget.add(asked)))?.code, JSON.stringify(asked)).toBe(code);
    }
    expect((await plan())?.sections.flatMap(({ rows }) => rows)).toHaveLength(1);
  });
});

describe("changing the Budget", () => {
  it("changes only what's set", async () => {
    const id = await added({ name: "Gym", kind: EXPENSE, amount: "30", due: "2055-01-05" });
    const { action, row } = await budget.set({ id, amount: "24.5", often: BudgetOften.QUARTERLY });
    expect(action?.what).toBe("Changed “Gym” in the Budget");
    expect(row?.row.value).toMatchObject({
      title: "Gym",
      when: { starts: "2055-01-05" },
      repeat: { rule: "FREQ=MONTHLY;INTERVAL=3" },
      budget: { kind: EXPENSE, amount: "24.50" },
    });
    expect(row?.monthly).toBe("8.17");
    expect((await budget.set({ id, amount: "24.50" })).action).toBeUndefined();
    expect((await budget.set({ id, amount: "" })).row?.row.value).toMatchObject({
      budget: { amount: "" },
    });
  });

  it("makes it another kind, with what that kind can't have gone", async () => {
    const id = await added({ name: "Gym", kind: EXPENSE, amount: "30", byHand: true });
    await added({ name: "Music", kind: SUBSCRIPTION });
    const { row } = await budget.set({ id, kind: SUBSCRIPTION, due: "2055-01-09" });
    expect(row?.row.value).toMatchObject({ task: true, when: { starts: "2055-01-09" } });
    expect(await namesIn(SUBSCRIPTION)).toEqual(["Music", "Gym"]);

    const spent = (await budget.set({ id, kind: BUDGET })).row?.row.value;
    expect(spent).toMatchObject({ task: false, budget: { kind: BUDGET } });
    expect(spent && "when" in spent && spent.when).toBeFalsy();
    expect((await refusalOf(budget.set({ id, byHand: true })))?.code).toBe(Code.FailedPrecondition);
  });

  it("renames an item and a heading, unless their name changed since", async () => {
    const gym = await added({ name: "Gym", kind: EXPENSE });
    const home = await added({ name: "Home", kind: EXPENSE, heading: true });
    expect((await budget.set({ id: gym, name: "Pool", was: "Gym" })).action?.what).toBe(
      "Renamed “Gym” to “Pool” in the Budget",
    );
    await budget.set({ id: home, name: "Flat", was: "Home" });
    expect(await namesIn(EXPENSE)).toEqual(["Pool", "Flat"]);

    const stale = await refusalOf(budget.set({ id: gym, name: "Yoga", was: "Gym" }));
    expect(stale?.message).toBe("Its name has changed since you read it. Now it's “Pool”.");
    expect((await refusalOf(budget.set({ id: gym, name: "Yoga" })))?.code).toBe(
      Code.InvalidArgument,
    );
    expect((await refusalOf(budget.set({ id: home, amount: "9" })))?.code).toBe(
      Code.FailedPrecondition,
    );
    expect(await namesIn(EXPENSE)).toEqual(["Pool", "Flat"]);
  });

  it("refuses what isn't a row of the Budget", async () => {
    const { sams, home } = household;
    const milk = newId();
    await make(sams, itemCreate(milk, home, { title: "Milk" }));
    expect(await refusalOf(budget.set({ id: milk, amount: "2" }))).toEqual({
      code: Code.FailedPrecondition,
      message: "“Milk” isn't an item or a heading of the Budget.",
    });
    expect((await refusalOf(budget.delete({ ids: [milk] })))?.code).toBe(Code.FailedPrecondition);
    expect((await refusalOf(budget.set({ id: newId(), amount: "2" })))?.code).toBe(Code.NotFound);
    expect((await refusalOf(budget.set({ id: milk })))?.code).toBe(Code.InvalidArgument);
  });

  it("moves a heading with what's under it, also to another kind", async () => {
    await added({ name: "Food", kind: EXPENSE });
    const fun = await added({ name: "Fun", kind: EXPENSE, heading: true });
    const films = await added({ name: "Films", beside: { case: "after", value: fun } });
    const music = await added({ name: "Music", kind: SUBSCRIPTION });

    const moved = await budget.move({ ids: [fun], beside: { case: "before", value: music } });

    expect(moved.action?.what).toBe("Moved “Fun” and 1 item in the Budget");
    expect(moved.rows.map(wordsOf)).toEqual(["Fun", "Films"]);
    expect(moved.rows[0]?.row.value?.id).not.toBe(fun);
    expect(moved.rows[1]?.row.value?.id).toBe(films);
    expect(await namesIn(SUBSCRIPTION)).toEqual(["Fun", "Films", "Music"]);
    expect(await namesIn(EXPENSE)).toEqual(["Food"]);

    const above = { case: "before", value: music } as const;
    expect((await budget.move({ ids: [films], beside: above })).action).toBeUndefined();
    const beside = { case: "after", value: films } as const;
    expect((await refusalOf(budget.move({ ids: [films], beside })))?.code).toBe(
      Code.InvalidArgument,
    );
    expect((await refusalOf(budget.move({ ids: [films] })))?.code).toBe(Code.InvalidArgument);
  });

  it("deletes a heading without what's under it", async () => {
    const fun = await added({ name: "Fun", kind: EXPENSE, heading: true });
    const films = await added({
      ...{ name: "Films", amount: "12", beside: { case: "after", value: fun } },
    });
    await budget.delete({ ids: [fun] });
    expect(await namesIn(EXPENSE)).toEqual(["Films"]);
    const { action, budget: now } = await budget.delete({ ids: [films] });
    expect(action?.what).toBe("Deleted “Films” from the Budget");
    expect(sumsIn(now).out).toBe("0");
  });

  it("keeps what a debt still owes", async () => {
    const card = await added({ name: "Card", kind: DEBT, amount: "200", due: "2055-01-15" });
    const noBalance = await refusalOf(budget.addStatement({ itemId: card, rate: "19.9" }));
    expect(noBalance?.message).toBe("“Card” has no statement yet, so say what it owes too.");

    const first = await budget.addStatement({
      ...{ itemId: card, balance: "1500", rate: "19.9", on: "2054-12-01" },
    });
    expect(first.action?.what).toBe("Added a statement to “Card” in the Budget");
    expect(first.statement).toMatchObject({
      ...{ on: "2054-12-01", balance: "1500", rate: "19.9", setBy: "housemate" },
    });
    pass(1000);
    const { debt, statement } = await budget.addStatement({ itemId: card, balance: "1000" });
    expect(statement).toMatchObject({ on: "2054-12-22", balance: "1000", rate: "" });
    expect(debt?.row.value).toMatchObject({ budget: { debt: { owed: "1000", rate: "19.9" } } });

    const deleted = await budget.deleteStatement({ id: statement?.id ?? "" });
    expect(deleted.debt?.row.value).toMatchObject({ budget: { debt: { owed: "1324.88" } } });
    expect((await refusalOf(budget.deleteStatement({ id: newId() })))?.code).toBe(Code.NotFound);
    const rent = await added({ name: "Rent", kind: EXPENSE });
    for (const [asked, code] of [
      [{ itemId: rent, balance: "9" }, Code.FailedPrecondition],
      [{ itemId: card }, Code.InvalidArgument],
      [{ itemId: card, balance: "9", on: "2054-12-23" }, Code.InvalidArgument],
      [{ itemId: card, rate: "a lot" }, Code.InvalidArgument],
    ] as const) {
      expect((await refusalOf(budget.addStatement(asked)))?.code).toBe(code);
    }
  });
});

describe("a draft of the Budget", () => {
  let salary: string;
  let rent: string;
  let card: string;
  let draftId: string;

  beforeEach(async () => {
    salary = await added({ name: "Salary", kind: INCOME, amount: "3000" });
    rent = await added({ name: "Rent", kind: EXPENSE, amount: "900" });
    card = await added({ name: "Card", kind: DEBT, amount: "200" });
    await budget.addStatement({ itemId: card, balance: "1500", rate: "10" });
    pass(1000);
    const { action, budget: now } = await budget.createDraft({ name: " Cheaper " });
    expect(action?.what).toBe("Started the draft “Cheaper”");
    draftId = now?.draft?.id ?? "";
    pass(1000);
  });

  it("takes every change, and leaves the plan as it is", async () => {
    const before = await plan();

    const gym = await added({ name: "Gym", kind: EXPENSE, amount: "30", draftId });
    await budget.set({ id: gym, amount: "20", byHand: true, draftId });
    await budget.set({ id: rent, amount: "800", name: "Flat", was: "Rent", draftId });
    const moved = await budget.move({ ids: [rent], kind: SUBSCRIPTION, draftId });
    expect(moved.rows[0]).toMatchObject({ mark: DraftMark.CHANGED });
    const owed = await budget.addStatement({ itemId: card, balance: "0", rate: "0", draftId });
    expect(owed.statement).toMatchObject({ id: "", balance: "0", setBy: "housemate" });
    const { action, budget: now } = await budget.delete({ ids: [salary], draftId });

    expect(action?.what).toBe("Deleted “Salary” from the draft “Cheaper”");
    expect(now?.draft).toMatchObject({ name: "Cheaper", changes: 4 });
    expect(sumsIn(now)).toEqual({ income: "0", out: "1020", left: "-1020" });
    expect(now?.planned).toMatchObject({ income: "3000", out: "1100", left: "1900" });
    expect(await plan()).toEqual(before);
    expect(await namesIn(SUBSCRIPTION, draftId)).toEqual(["Flat"]);

    const removed = await refusalOf(budget.set({ id: salary, amount: "1", draftId }));
    expect(removed?.message).toContain("This draft takes “Salary” out.");
  });

  it("comes to what the app shows, to the cent, like the plan", async () => {
    const { WEEKLY, FORTNIGHTLY, TWICE_MONTHLY, QUARTERLY, YEARLY } = BudgetOften;
    await added({ name: "Cleaner", kind: EXPENSE, amount: "33.33", often: WEEKLY });
    await added({ name: "Classes", kind: EXPENSE, amount: "19.99", often: FORTNIGHTLY });
    await added({ name: "Food", kind: BUDGET, amount: "410.10" });
    const extra = { kind: INCOME, amount: "77.77", often: TWICE_MONTHLY };
    await added({ name: "Extra", ...extra, draftId });
    await added({ name: "Gas", kind: EXPENSE, amount: "100.01", often: QUARTERLY, draftId });
    await budget.set({ id: rent, amount: "10000.03", often: YEARLY, draftId });
    await budget.addStatement({ itemId: card, balance: "120.45", rate: "24.95", draftId });
    await budget.delete({ ids: [salary], draftId });

    const { alexes } = household;
    await alexes.sync();
    const budgetId = alexes.space(SpaceKind.BUDGET);
    const inBudget = ({ spaceId, id }: { spaceId: string; id: string }) =>
      spaceId === budgetId && id !== budgetId;
    const held = {
      items: [...alexes.items.values()].filter(inBudget),
      lines: [...alexes.lines.values()].filter(inBudget),
      statements: [...alexes.statements.values()],
    };
    const today = "2054-12-22";
    const changes = alexes.draftChanges.values();
    const { marks, ...drafted } = layDraft(budgetId, held, draftId, changes, today);
    const removed = new Set([...marks.keys()].filter((id) => marks.get(id) === "removed"));
    const inApp = ({ income, out }: BudgetReading) => ({
      income: amountDecimal(income, ""),
      out: amountDecimal(out, ""),
      left: amountDecimal(income - out, ""),
    });

    const { budget: planned } = await budget.get({});
    expect(planned?.sums).toMatchObject(inApp(readBudget(budgetId, held, today)));
    const { budget: tried } = await budget.get({ draftId });
    expect(tried?.sums).toMatchObject(inApp(readBudget(budgetId, drafted, today, removed)));
    expect(tried?.sums).not.toEqual(planned?.sums);
  });

  it("gives up one change, or only a statement", async () => {
    await budget.set({ id: card, amount: "300", draftId });
    await budget.addStatement({ itemId: card, balance: "900", draftId });
    await budget.set({ id: rent, amount: "800", draftId });

    const kept = await budget.revertDraftChange({
      ...{ id: draftId, targetId: card, onlyStatement: true },
    });
    expect(kept.action?.what).toBe("Took the statement of “Card” out of the draft “Cheaper”");
    expect(kept.budget?.draft?.changes).toBe(2);
    const { budget: now, row } = await budget.revertDraftChange({ id: draftId, targetId: rent });
    expect(row).toMatchObject({ monthly: "900" });
    expect(now?.draft?.changes).toBe(1);
    expect(sumsIn(now).out).toBe("1200");

    for (const asked of [
      { id: draftId, targetId: rent },
      { id: draftId, targetId: card, onlyStatement: true },
    ]) {
      expect((await refusalOf(budget.revertDraftChange(asked)))?.code).toBe(Code.NotFound);
    }
  });

  it("becomes the plan, which can start another draft from before it", async () => {
    const nothing = await refusalOf(budget.applyDraft({ id: draftId }));
    expect(nothing?.message).toBe("“Cheaper” changes nothing, so the plan would stay as it is.");
    await budget.set({ id: rent, amount: "800", draftId });

    const { action, budget: now, before } = await budget.applyDraft({ id: draftId });

    expect(action?.what).toBe("Made the draft “Cheaper” the plan");
    expect(sumsIn(now)).toEqual({ income: "3000", out: "1000", left: "2000" });
    expect(before).toMatchObject({ untilDraft: "Cheaper", changedBy: "housemate" });
    expect((await refusalOf(budget.applyDraft({ id: draftId })))?.code).toBe(Code.NotFound);

    const back = await budget.createDraft({ name: "Back", planId: before?.id ?? "" });
    expect(back.budget?.draft?.changes).toBe(1);
    expect(sumsIn(back.budget).out).toBe("1100");
    expect((await refusalOf(budget.createDraft({ name: "Back", planId: newId() })))?.code).toBe(
      Code.NotFound,
    );
  });

  it("is renamed and thrown away", async () => {
    const { action, draft } = await budget.renameDraft({ id: draftId, name: "Leaner" });
    expect(action?.what).toBe("Renamed the draft “Cheaper” to “Leaner”");
    expect(draft?.name).toBe("Leaner");
    expect((await budget.renameDraft({ id: draftId, name: "Leaner" })).action).toBeUndefined();
    expect((await refusalOf(budget.renameDraft({ id: draftId, name: "" })))?.code).toBe(
      Code.InvalidArgument,
    );
    await budget.discardDraft({ id: draftId });
    expect((await budget.listDrafts({})).drafts).toEqual([]);
    expect((await refusalOf(budget.discardDraft({ id: draftId })))?.code).toBe(Code.NotFound);
  });

  describe("and undoing", () => {
    const everything = async () => {
      const { drafts } = await budget.listDrafts({});
      const open = await Promise.all(
        drafts.map(async ({ id, name }) => {
          const { changes, sums } = await budget.getDraft({ id });
          return { name, sums, changes: changes.map(({ mark, now }) => ({ mark, now })) };
        }),
      );
      return { plan: await plan(), open };
    };

    describe("an action", () => {
      let fun: string;
      let gym: string;
      let statement: string;

      beforeEach(async () => {
        fun = await added({ name: "Fun", kind: EXPENSE, heading: true });
        await added({ name: "Films", amount: "12", beside: { case: "after", value: fun } });
        gym = await added({ name: "Gym", kind: EXPENSE, amount: "30", draftId });
        await budget.set({ id: rent, amount: "850", draftId });
        await budget.addStatement({ itemId: card, balance: "700", draftId });
        statement = (await budget.listStatements({ itemId: card })).statements[0]?.id ?? "";
        pass(1000);
      });

      const seen = async () => {
        const { plan: now, open } = await everything();
        return {
          sums: now?.sums,
          rows: now?.sections.flatMap(({ rows }) => rows.map(wordsOf)),
          drafts: open.map(({ name, sums }) => ({ name, sums })),
        };
      };

      const water = { name: "Water", kind: EXPENSE, amount: "9" };
      const flat = { name: "Flat", was: "Rent" };
      const acts: [string, () => Promise<{ action?: object | undefined }>][] = [
        ["adds to the plan", () => budget.add({ ...water, byHand: true })],
        [
          "makes a bill a budget",
          () => budget.set({ id: rent, amount: "1", kind: BUDGET, ...flat }),
        ],
        [
          "changes when a bill comes",
          () =>
            budget.set({ id: rent, often: BudgetOften.YEARLY, due: "2055-02-03", byHand: true }),
        ],
        ["moves a heading", () => budget.move({ ids: [fun], kind: SUBSCRIPTION })],
        ["deletes from the plan", () => budget.delete({ ids: [fun, card] })],
        ["adds a statement", () => budget.addStatement({ itemId: card, balance: "5" })],
        ["deletes a statement", () => budget.deleteStatement({ id: statement })],
        ["adds to a draft", () => budget.add({ ...water, draftId })],
        ["changes what a draft adds", () => budget.set({ id: gym, amount: "1", draftId })],
        ["renames in a draft", () => budget.set({ id: rent, amount: "", ...flat, draftId })],
        ["moves in a draft", () => budget.move({ ids: [fun], kind: SUBSCRIPTION, draftId })],
        ["deletes in a draft", () => budget.delete({ ids: [gym, salary, rent], draftId })],
        [
          "adds a statement to a draft",
          () => budget.addStatement({ itemId: card, balance: "5", draftId }),
        ],
        [
          "takes a change out of a draft",
          () => budget.revertDraftChange({ id: draftId, targetId: rent }),
        ],
        [
          "takes a statement out of a draft",
          () => budget.revertDraftChange({ id: draftId, targetId: card, onlyStatement: true }),
        ],
        ["renames a draft", () => budget.renameDraft({ id: draftId, name: "Leaner" })],
        ["starts a draft", () => budget.createDraft({ name: "Another" })],
      ];

      it.each(acts)("that %s is put back", async (_, act) => {
        const [before, beforeSeen] = [await everything(), await seen()];
        expect((await act()).action).toBeDefined();
        expect(await everything()).not.toEqual(before);
        pass(1000);

        expect(await undoLast(program)).toBeNull();
        expect(await seen()).toEqual(beforeSeen);
      });
    });

    it("leaves a statement deleted once someone else deleted its debt", async () => {
      await budget.addStatement({ itemId: card, balance: "700" });
      pass(1000);
      const { statements } = await budget.listStatements({ itemId: card });
      await budget.deleteStatement({ id: statements[0]?.id ?? "" });
      pass(1000);
      await make(household.alexes, change("delete", { id: card }));

      expect(await undoLast(program)).toBe("It has changed since, so it stays.");
    });

    it("brings back a draft that was thrown away", async () => {
      await budget.set({ id: rent, amount: "850", draftId });
      await added({ name: "Gym", kind: EXPENSE, amount: "30", draftId });
      const before = (await everything()).open;
      await budget.discardDraft({ id: draftId });
      expect(await undoLast(program)).toBeNull();
      const after = (await everything()).open;
      expect(after).toMatchObject(
        before.map(({ name, sums }) => ({ name, sums: { out: sums?.out, left: sums?.left } })),
      );
      expect(after[0]?.changes).toHaveLength(2);
    });

    it("puts the plan back once a draft took its place, unless it changed since", async () => {
      await budget.set({ id: rent, amount: "850", name: "Flat", was: "Rent", draftId });
      await added({ name: "Gym", kind: EXPENSE, amount: "30", draftId });
      await budget.delete({ ids: [salary], draftId });
      await budget.addStatement({ itemId: card, balance: "5", draftId });
      const before = await plan();
      pass(1000);
      await budget.applyDraft({ id: draftId });
      pass(1000);

      expect(await undoLast(program)).toBeNull();
      const back = await plan();
      expect(back?.sums).toEqual(before?.sums);
      expect(back?.sections.flatMap(({ rows }) => rows.map(wordsOf))).toEqual(
        before?.sections.flatMap(({ rows }) => rows.map(wordsOf)),
      );
      const { plans } = await budget.listPlans({});
      expect(plans.map(({ untilDraft }) => untilDraft)).toEqual(["Cheaper, undone", "Cheaper"]);

      const next = await budget.createDraft({ name: "Next" });
      const id = next.budget?.draft?.id ?? "";
      await budget.set({ id: rent, amount: "1", draftId: id });
      pass(1000);
      await budget.applyDraft({ id });
      pass(1000);
      await make(household.alexes, change("budgetSetAmount", { itemId: rent, amount: 500n }));
      expect(await undoLast(program)).toBe("It has changed since, so it stays.");
      expect((await budget.get({ kind: EXPENSE })).budget?.sections[0]?.monthly).toBe("5");
    });

    it("leaves alone what someone else did to the same draft since", async () => {
      const { alexes } = household;
      await budget.set({ id: rent, amount: "850", draftId });
      pass(1000);
      const heating = await budget.set({ id: card, amount: "150", draftId });
      pass(1000);
      const { actions } = await program.history.list({ limit: 2 });
      expect(actions[0]?.id).toBe(heating.action?.id);
      await program.history.undo({ actionId: actions[1]?.id ?? "" });
      const { changes } = await budget.getDraft({ id: draftId });
      expect(changes).toHaveLength(1);

      await make(alexes, change("draftDiscard", { draftId }));
      expect(await undoLast(program)).toBe("That draft is gone, so there is nothing to take back.");
    });

    it("keeps a draft someone else has added to", async () => {
      const { budget: started } = await budget.createDraft({ name: "Another" });
      const { alexes } = household;
      await alexes.sync();
      const line = newId();
      await make(
        alexes,
        change("draftChange", {
          draftId: started?.draft?.id ?? "",
          targetId: rent,
          change: 3,
          target: { case: "item", value: {} },
        }),
        lineCreate(line, alexes.space(SpaceKind.BUDGET), "Extras", { kind: 2, budgetKind: 2 }),
      );
      expect(await undoLast(program)).toBe("It has changed since, so it stays.");
      expect((await budget.listDrafts({})).drafts).toHaveLength(2);
    });
  });
});
