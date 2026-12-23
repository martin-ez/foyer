import { reset } from "cloudflare:test";
import {
  type ChangeValue,
  change,
  changeAmount,
  changeDue,
  changeOften,
  changeOwed,
  changePaidByHand,
  changeTick,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type BudgetNow,
  budgetOf,
  statementToTakeBack,
} from "../../../client/src/documents/budget/budget-now";
import {
  draftsListed,
  goBackTo,
  makeThePlan,
  rename,
  tryChanges,
} from "../../../client/src/documents/budget/drafts";
import { moveTo } from "../../../client/src/documents/budget/moving";
import type { Household } from "../../../client/src/documents/household/household";
import { Holding } from "../../../client/src/documents/moving/holding";
import { budgetSpaceOf, planOf } from "../../../client/src/documents/sync/rows";
import type { On } from "../../../client/src/documents/writing/editor";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";
import { OpenEditor } from "./open-editor";

const { BUDGET, EXPENSE, SUBSCRIPTION } = BudgetKind;
const today = "2026-12-22";

let alex: SignedIn;
let phone: OpenApp;
let laptop: OpenApp;
let page: OpenEditor;
let household: Household;

beforeEach(async () => {
  alex = await signIn("member@example.com");
  const sam = await signIn("housemate@example.com");
  [phone, laptop] = await Promise.all([OpenApp.open(alex), OpenApp.open(sam)]);
  page = new OpenEditor(phone, "budget");
  ({ household } = page);
  await add("expenses", "Phone 85", "Rent 2100");
  await add("subscriptions", "Music 11.99", "Gym 36.99");
  await add("debt", "Card 250");
});

afterEach(async () => {
  await closeApps();
  await reset();
});

async function add(kind: string, ...rows: string[]): Promise<void> {
  const list = new OpenEditor(phone, kind, page);
  list.add();
  for (const row of rows) {
    list.type(row);
    list.press("Enter");
  }
  list.press("Enter");
  await phone.sent();
}

function itemOf(title: string): Item {
  const items = [...household.view.get().rows.item.values()];
  const item = items.find((each) => each.title === title);
  if (!item) throw new Error(`There's no ${title}.`);
  return item;
}

function planOn({ state }: OpenApp, rows = state.rows) {
  const { items, lines, statements } = planOf(rows, budgetSpaceOf(rows)?.id ?? "");
  return {
    items: items
      .map(({ title, budget, repeat, when, task, position }) => ({
        ...{ title, kind: budget?.kind, amount: budget?.amount, repeat, task, position },
        due: when?.starts,
      }))
      .sort((one, other) => (one.title < other.title ? -1 : 1)),
    lines: lines.map(({ text, kind, budgetKind, position }) => [text, kind, budgetKind, position]),
    statements: statements.map(({ on, balance, rate }) => [on, balance, rate]),
  };
}

async function isTakenIn(): Promise<void> {
  const foreseen = planOn(phone);
  await phone.sent();
  expect(phone.refused).toEqual([]);
  expect(planOn(phone)).toEqual(foreseen);
  await laptop.shows(() => expect(planOn(laptop)).toEqual(foreseen));
}

function changesEverything(): void {
  const { rows } = household.view.get();
  const card = itemOf("Card");
  household.make(...changeAmount(itemOf("Phone").id, 60_00));
  household.make(...changePaidByHand(itemOf("Rent"), true, today));
  household.make(...changeOften(itemOf("Rent"), "yearly", today));
  household.make(...changeDue(itemOf("Rent"), "2027-01-31", today));
  household.make(
    ...changeOwed(card, rows.debtStatement.values(), { balance: 4120_00, rate: 19_90 }, today)
      .changes,
  );
  moveTo(household, page.editor, itemOf("Gym").id, BUDGET);
  page.tap("Music");
  page.press(..."Music".split("").map(() => "Backspace"), "Backspace");
  page.tap("Phone");
  page.press("Enter");
  page.type("# Health");
  page.press("Enter");
  page.type("Dentist 40");
  page.editor.stop();
}

describe("the Budget's pages", () => {
  it("add what's typed, with its amount, for everyone", async () => {
    await isTakenIn();
    expect(planOn(laptop).items).toMatchObject([
      { title: "Card", amount: 250_00n },
      { title: "Gym", amount: 36_99n, kind: SUBSCRIPTION },
      { title: "Music", amount: 11_99n },
      { title: "Phone", amount: 85_00n, kind: EXPENSE },
      { title: "Rent", amount: 2100_00n },
    ]);
  });

  it("change the plan as the household then has it", async () => {
    changesEverything();
    expect(page.page).toEqual([
      ...["[] Phone", "# Health", "[] Dentist", "[ ] Rent"],
      ...["[] Card", "[] Gym"],
    ]);
    await isTakenIn();
  });

  it.each([
    ["the plan", () => {}],
    ["a draft", () => tryChanges(household)],
  ])("take back what someone did in %s, one thing at a time", async (_, start) => {
    start();
    const { editor } = page;
    const shown = () => {
      const { rows, draft } = household.view.get();
      return [page.page, planOn(phone, rows), new Map(draft?.marks)];
    };
    const changed = (title: string, how: (item: Item) => ChangeValue[]) => () => {
      page.tap(title);
      editor.change((view, id) => how(view.item(id) as Item));
      editor.stop();
    };
    const typed = (title: string, keys: () => void) => () => {
      page.tap(title);
      keys();
      editor.stop();
    };
    const steps = [
      changed("Phone", ({ id }) => changeAmount(id, 60_00)),
      changed("Rent", (item) => changePaidByHand(item, true, today)),
      changed("Rent", (item) => changeOften(item, "yearly", today)),
      changed("Rent", (item) => changeDue(item, "2027-01-31", today)),
      changed("Card", (item) => changeOwed(item, [], { balance: 4120_00 }, today).changes),
      () => void moveTo(household, editor, itemOf("Gym").id, BUDGET),
      typed("Rent", () => page.type(" and water")),
      typed("Music", () => editor.deleteOn(editor.on.get() as On)),
    ];
    const before = steps.map((step) => {
      const was = shown();
      page.wait(5_000);
      step();
      expect(shown()).not.toEqual(was);
      return was;
    });
    for (const was of before.reverse()) {
      editor.takeBack();
      expect(shown()).toEqual(was);
    }
    await phone.sent();
    expect(phone.refused).toEqual([]);
    expect(page.page).toEqual(["[] Phone", "[] Rent", "[] Card", "[] Music", "[] Gym"]);
    await laptop.shows(() => expect(planOn(laptop)).toEqual(planOn(phone)));
  });

  it("move a bill's due date on when it's ticked, and back when it's unticked", async () => {
    household.make(...changePaidByHand(itemOf("Rent"), true, today));
    const { id } = itemOf("Rent");
    household.make(changeTick(id, "2027-01-01", true, today));
    expect(itemOf("Rent").when?.starts).toBe("2027-02-01");
    await isTakenIn();

    household.make(changeTick(id, "2027-01-01", false, today));
    expect(itemOf("Rent").when?.starts).toBe("2027-01-01");
    await isTakenIn();
  });
});

describe("lines dragged on the Budget's page", () => {
  const dragUnder = (title: string, after: string) => {
    const holding = new Holding(page.editor, household);
    const { lines } = planOf(household.view.get().rows, page.paper.id);
    const id = lines.find(({ text }) => text === title)?.id ?? itemOf(title).id;
    holding.lift(page.paper, id);
    const place = { parentId: page.paper.id, after, isInside: false, y: 0 };
    holding.hover({ paper: page.paper, place });
    holding.letGo(true);
  };

  it.each([
    ["the plan", () => {}],
    ["a draft", () => tryChanges(household)],
  ])("go to another kind in %s, a heading with its lines, and back with Undo", async (_, start) => {
    await add("budgets", "Fuel 180", "# Savings", "Holiday 300");
    const before = planOn(phone);
    start();
    dragUnder("Fuel", itemOf("Rent").id);
    dragUnder("Savings", "subscriptions");
    const { reading } = budgetOf(household.view.get(), today) as BudgetNow;
    const inKinds = reading.sections.map(({ rows }) =>
      rows
        .filter(({ id }) => household.view.get().draft?.marks.get(id) !== "removed")
        .map((row) => (row.is === "item" ? row.item.title : row.line.text)),
    );
    expect(inKinds).toEqual([
      ...[[], ["Phone", "Rent", "Fuel"], ["Card"]],
      ...[["Savings", "Holiday", "Music", "Gym"], []],
    ]);
    await isTakenIn();

    page.editor.takeBack();
    page.editor.takeBack();
    await isTakenIn();
    expect(planOn(phone, household.view.get().rows)).toEqual(before);
  });
});

describe("a draft of the Budget", () => {
  it("leaves the plan alone, and becomes what the household has as the plan", async () => {
    const before = planOn(laptop);
    tryChanges(household);
    rename(household, "Tighter");
    changesEverything();
    const shown = page.page;
    await isTakenIn();
    expect(planOn(laptop)).toEqual(before);

    makeThePlan(household);
    expect(page.page).toEqual(shown.filter((row) => row !== "[] Music"));
    await isTakenIn();
  });

  it("takes back only the statement it sets for a Debt, even if it's already gone", async () => {
    const owes = (balance: number) => {
      const { rows } = household.view.get();
      const statements = rows.debtStatement.values();
      return changeOwed(itemOf("Card"), statements, { balance }, today).changes;
    };
    const statement = () => statementToTakeBack(household.view.get(), itemOf("Card"), today);
    const takeBack = (statementId: string) =>
      household.make(change({ case: "debtDeleteStatement", value: { statementId } }));
    household.make(...owes(4120_00));
    await isTakenIn();
    const before = planOn(laptop);
    const planned = statement()?.id ?? "";

    tryChanges(household);
    household.make(...owes(3000_00));
    await phone.sent();
    const drafted = statement()?.id ?? "";
    takeBack(drafted);
    takeBack(drafted);
    takeBack(planned);
    await isTakenIn();
    expect(planOn(laptop)).toEqual(before);
    expect(household.view.get().draft?.changes).toBe(0);
  });

  it("can be undone once it's the plan, and an earlier plan gone back to", async () => {
    const before = planOn(phone);
    tryChanges(household);
    household.make(...changeAmount(itemOf("Phone").id, 60_00));
    household.make(...changePaidByHand(itemOf("Rent"), true, today));
    await phone.sent();
    makeThePlan(household);
    await phone.sent();
    await phone.shows(({ rows }) => expect(rows.budgetVersion.size).toBe(1));
    page.takeOffer();
    await phone.sent();

    expect(page.said).toBe("The plan is as it was");
    await phone.shows(() => expect(planOn(phone)).toEqual(before));
    expect(phone.refused).toEqual([]);

    const { earlier } = draftsListed(household, household.view.get(), today);
    const tighter = earlier.find(({ name }) => name.includes("undone"));
    goBackTo(household, tighter?.id ?? "");
    await phone.sent();
    await phone.shows(() => expect(Number(itemOf("Phone").budget?.amount)).toBe(60_00));
  });
});
