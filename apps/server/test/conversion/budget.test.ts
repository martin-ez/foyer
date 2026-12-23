import { reset } from "cloudflare:test";
import {
  BudgetDraftChangeKind,
  BudgetDraftTarget,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { BudgetKind as NewBudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { BudgetDraftChangeKind as NewChangeKind } from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { change as newChange } from "../documents/device";
import {
  budgetItemCreate,
  debtSetStatement,
  draftChange,
  draftCreate,
  itemDelete,
  itemSetAmount,
  itemSetBudgetKind,
  listLineCreate,
  taskTick,
} from "../sync-device";
import {
  change,
  convert,
  make,
  moveIn,
  moveOut,
  noticed,
  openNewApp,
  type Person,
  spaceOfKind,
  tamperWithTodays,
} from "./home";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-11-21T12:00:00Z") });
});

afterEach(async () => {
  moveOut();
  vi.useRealTimers();
  await reset();
});

async function household(): Promise<{ alex: Person; budget: string }> {
  const alex = await moveIn("member@example.com");
  return { alex, budget: await spaceOfKind(alex, SpaceKind.BUDGET) };
}

describe("converting the Budget", () => {
  it("keeps every kind of item with its amount, when it's due, and who pays it", async () => {
    const { alex, budget } = await household();
    const of = (values: Partial<Parameters<typeof budgetItemCreate>[0]>) =>
      make(alex, budgetItemCreate({ spaceId: budget, ...values }));
    const rent = await of({ title: "Rent", amount: 1_200_00n, paidByHand: true });
    const pay = await of({ title: "Pay", budgetKind: BudgetKind.INCOME, amount: 3_000_01n });
    const music = await of({ title: "Music", budgetKind: BudgetKind.SUBSCRIPTION });
    const food = await of({
      ...{ title: "Food", budgetKind: BudgetKind.BUDGET, amount: 400_00n },
      date: "",
    });
    await change(
      alex,
      taskTick({ itemId: rent, occurrence: "2026-12-01", nextDate: "2027-01-01" }),
    );

    expect(await convert()).toEqual([]);

    const { items, ticks } = await openNewApp(alex);
    expect(items.get(rent)).toMatchObject({
      ...{ parentId: budget, title: "Rent", task: true, repeat: "FREQ=MONTHLY" },
      when: { starts: "2027-01-01" },
      budget: { kind: NewBudgetKind.EXPENSE, amount: 1_200_00n },
    });
    expect(items.get(pay)).toMatchObject({
      ...{ task: false, budget: { kind: NewBudgetKind.INCOME, amount: 3_000_01n } },
    });
    expect(items.get(music)?.budget?.kind).toBe(NewBudgetKind.SUBSCRIPTION);
    expect(items.get(food)).toMatchObject({
      ...{ repeat: "FREQ=MONTHLY", budget: { kind: NewBudgetKind.BUDGET, amount: 400_00n } },
    });
    expect(items.get(food)?.when).toBeUndefined();
    expect([...ticks.values()]).toMatchObject([{ itemId: rent, occurrence: "2026-12-01" }]);
  });

  it("keeps an item that has no due date yet, or stopped being paid by hand", async () => {
    const { alex, budget } = await household();
    const rent = await make(alex, budgetItemCreate({ spaceId: budget, paidByHand: true }));
    await change(alex, itemSetBudgetKind(rent, BudgetKind.INCOME));

    expect(await convert()).toEqual([]);

    expect((await openNewApp(alex)).items.get(rent)?.task).toBe(false);
  });

  it("keeps each Debt's statements, with the rate that held on each day", async () => {
    const { alex, budget } = await household();
    const loan = await make(
      alex,
      budgetItemCreate({ spaceId: budget, title: "Loan", budgetKind: BudgetKind.DEBT }),
    );
    const first = debtSetStatement({
      itemId: loan,
      on: "2026-10-01",
      balance: 900_00n,
      rate: 1990,
    });
    const second = debtSetStatement({ itemId: loan, on: "2026-11-01", balance: 850_55n });
    await change(alex, first, second);

    expect(await convert()).toEqual([]);

    const statements = [...(await openNewApp(alex)).statements.values()];
    expect(statements).toHaveLength(2);
    expect(statements).toContainEqual(
      expect.objectContaining({ itemId: loan, on: "2026-10-01", balance: 900_00n, rate: 1990 }),
    );
    const later = statements.find(({ on }) => on === "2026-11-01");
    expect(later).toMatchObject({ balance: 850_55n, setBy: alex.memberId });
    expect(later?.rate).toBeUndefined();
  });

  it("keeps the household's own headings under their kind, and makes one of any other line", async () => {
    const { alex, budget } = await household();
    const rent = await make(alex, budgetItemCreate({ spaceId: budget, title: "Rent" }));
    const lines = await Promise.all(
      [{ markdown: "## Home", budgetKind: BudgetKind.EXPENSE, position: "A" }].map((line) =>
        make(alex, listLineCreate({ spaceId: budget, ...line })),
      ),
    );
    const plain = await make(
      alex,
      listLineCreate({
        ...{ spaceId: budget, markdown: "## Plain", position: "B" },
        budgetKind: BudgetKind.EXPENSE,
      }),
    );
    await tamperWithTodays("UPDATE list_lines SET markdown = 'Plain' WHERE id = ?", plain);
    const inside = await make(
      alex,
      listLineCreate({ spaceId: budget, parentId: rent, markdown: "Ask about the lease" }),
    );

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.lines.get(lines[0] ?? "")).toMatchObject({
      ...{ kind: LineKind.SMALL_HEADING, text: "Home", budgetKind: NewBudgetKind.EXPENSE },
    });
    expect(device.lines.get(plain)).toMatchObject({ kind: LineKind.SMALL_HEADING, text: "Plain" });
    expect(device.lines.get(inside)).toMatchObject({ parentId: rent, kind: LineKind.TEXT });
    expect(await noticed(alex, "budget heading")).toEqual(["Plain"]);
  });

  it("keeps open drafts open, and earlier plans that can be put back", async () => {
    const { alex, budget } = await household();
    const rent = await make(
      alex,
      budgetItemCreate({ spaceId: budget, title: "Rent", amount: 1_200_00n }),
    );
    const heading = await make(
      alex,
      listLineCreate({
        ...{ spaceId: budget, markdown: "# Home", budgetKind: BudgetKind.EXPENSE },
      }),
    );
    const applied = await make(alex, draftCreate("Move out"));
    const edit = (draftId: string, amount: bigint) =>
      draftChange({
        case: "draftChange",
        value: {
          ...{ draftId, targetId: rent, target: BudgetDraftTarget.ITEM },
          change: BudgetDraftChangeKind.EDIT,
          fields: { case: "item", value: { amount } },
        },
      });
    await change(alex, edit(applied, 900_00n));
    await change(
      alex,
      draftChange({ case: "draftApply", value: { draftId: applied, on: "2026-11-21" } }),
    );
    const open = await make(alex, draftCreate("Trim"));
    await change(
      alex,
      edit(open, 850_00n),
      draftChange({
        case: "draftChange",
        value: {
          ...{ draftId: open, targetId: heading, target: BudgetDraftTarget.LINE },
          change: BudgetDraftChangeKind.EDIT,
          fields: { case: "line", value: { markdown: "## The *flat*" } },
        },
      }),
    );
    await change(alex, itemSetAmount(rent, 950_00n));

    expect(await convert()).toEqual([]);

    const device = await openNewApp(alex);
    expect(device.drafts.get(applied)?.closedAt).toBeDefined();
    expect(device.drafts.get(open)).toMatchObject({ name: "Trim", madeBy: alex.memberId });
    expect(device.drafts.get(open)?.closedAt).toBeUndefined();
    const changes = [...device.draftChanges.values()].filter(({ draftId }) => draftId === open);
    expect(changes).toHaveLength(2);
    expect(changes).toContainEqual(
      expect.objectContaining({
        ...{ targetId: rent, change: NewChangeKind.EDIT },
        target: { case: "item", value: expect.objectContaining({ amount: 850_00n }) },
      }),
    );
    expect(changes).toContainEqual(
      expect.objectContaining({
        targetId: heading,
        target: {
          case: "line",
          value: expect.objectContaining({ kind: LineKind.SMALL_HEADING, text: "The *flat*" }),
        },
      }),
    );

    const [version] = [...device.versions.values()];
    expect(version).toMatchObject({ draftId: applied, draftName: "Move out" });
    const draftId = heading.replace(/^.{8}/, "01ffffff");
    const back = { draftId, versionId: version?.id ?? "", name: "Back", today: "2026-11-21" };
    expect(await device.make(newChange("draftFromVersion", back))).toEqual([null]);
    await device.sync();
    const putBack = [...device.draftChanges.values()].filter((each) => each.draftId === draftId);
    expect(putBack).toMatchObject([
      { targetId: rent, target: { case: "item", value: { amount: 1_200_00n } } },
    ]);
    expect(
      await device.make(newChange("draftApply", { draftId: open, today: "2026-11-21" })),
    ).toEqual([null]);
    await device.sync();
    expect(device.items.get(rent)?.budget?.amount).toBe(850_00n);
  });

  it("leaves out what a draft does to something the plan no longer has", async () => {
    const { alex, budget } = await household();
    const rent = await make(alex, budgetItemCreate({ spaceId: budget, title: "Rent" }));
    const open = await make(alex, draftCreate("Trim"));
    await change(
      alex,
      draftChange({
        case: "draftChange",
        value: {
          ...{ draftId: open, targetId: rent, target: BudgetDraftTarget.ITEM },
          change: BudgetDraftChangeKind.REMOVE,
        },
      }),
      itemDelete(rent),
    );

    expect(await convert()).toEqual([]);

    expect((await openNewApp(alex)).drafts.has(open)).toBe(true);
  });
});
