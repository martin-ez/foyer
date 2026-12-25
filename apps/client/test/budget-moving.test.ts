import { change, newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { budgetOf, rowFacts } from "../src/budget/budget-now";
import { moveTo } from "../src/budget/moving";
import { messages } from "../src/frame/messages";
import { Holding } from "../src/moving/holding";
import { Paper } from "../src/writing/paper";
import { PretendBudget, today } from "./pretend-budget";

const { INCOME, EXPENSE, SUBSCRIPTION, BUDGET } = BudgetKind;

let device: PretendBudget;
let holding: Holding;
let stop: () => void;
let salary: string;
let phone: string;
let housing: string;
let rent: string;
let water: string;
let gym: string;
let fuel: string;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
  holding = new Holding(device.editor, device.household);
  stop = holding.follow();
  salary = device.item(INCOME, "Salary", 3000_00);
  phone = device.item(EXPENSE, "Phone", 85_00);
  housing = device.heading(EXPENSE, "Housing");
  rent = device.item(EXPENSE, "Rent", 900_00);
  water = device.item(EXPENSE, "Water", 30_00);
  gym = device.item(SUBSCRIPTION, "Gym", 36_99);
  fuel = device.item(BUDGET, "Fuel", 180_00);
  messages.drop();
});

afterEach(async () => {
  stop();
  await device.close();
  vi.useRealTimers();
});

const said = () => messages.shown.get()?.words;
const spoken = () => messages.spoken.get()?.words;
const landingIds = (pageId?: string) =>
  device
    .paper(pageId)
    .landingRows(device.view)
    .map(({ id }) => id);
const kindOf = (id: string) => device.found(id)?.budget?.kind;
const takesOut = (id: string) => device.make(change({ case: "delete", value: { id } }));

function drag(id: string, after: string | null, pageId?: string) {
  holding.lift(device.paper(pageId), id);
  const place = { parentId: device.budget, after, isInside: false, y: 0 };
  holding.hover({ paper: device.paper(pageId), place });
  holding.letGo(true);
}

function choose(...ids: string[]) {
  const [first = "", ...others] = ids;
  holding.lift(device.paper(), first);
  holding.letGo(false);
  for (const id of others) holding.toggle(id);
}

describe("a held line of the Budget", () => {
  it("lands after any line, or under the name of a kind", () => {
    expect(landingIds()).toEqual([
      ...["income", salary],
      ...["expenses", phone, housing, rent, water],
      ...["debt", "subscriptions", gym, "budgets", fuel],
    ]);
    expect(landingIds("expenses")).toEqual([phone, housing, rent, water]);
    expect(landingIds(housing)).toEqual([rent, water]);
  });

  it("goes elsewhere in its kind", () => {
    drag(phone, rent);
    expect(device.names("expenses")).toEqual(["# Housing", "Rent", "Phone", "Water"]);
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Phone” moved");
  });

  it("changes its kind when it's dropped in another, which the page shows", () => {
    drag(phone, salary);
    expect(kindOf(phone)).toBe(INCOME);
    expect(device.names("income")).toEqual(["Salary", "Phone"]);
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Phone” is in Income");

    device.editor.takeBack();
    expect(kindOf(phone)).toBe(EXPENSE);
    expect(device.names("expenses")).toEqual(["Phone", "# Housing", "Rent", "Water"]);
  });

  it("is said to be in its new kind when it leaves the page, only until that's taken back", () => {
    moveTo(device.household, device.editor, phone, INCOME, true);
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Phone” is in Income");
    device.editor.takeBack();
    expect(kindOf(phone)).toBe(EXPENSE);

    moveTo(device.household, device.editor, phone, INCOME, false);
    expect(said()).toBe("“Phone” is in Income");
    device.editor.takeBack();
    expect(kindOf(phone)).toBe(EXPENSE);
    expect(said()).toBeUndefined();
  });

  it("gets the due date that its new kind needs, or loses it", () => {
    drag(fuel, "subscriptions");
    expect(device.names("subscriptions")).toEqual(["Fuel", "Gym"]);
    expect(device.found(fuel)?.when?.starts).toBe("2027-01-01");

    drag(gym, "budgets");
    expect(device.names("budgets")).toEqual(["Gym"]);
    expect(device.found(gym)?.when).toBeUndefined();
  });

  it("goes first in the kind or under the heading whose page it's on", () => {
    drag(water, null, "expenses");
    expect(device.names("expenses")).toEqual(["Water", "Phone", "# Housing", "Rent"]);
    drag(water, housing);
    drag(rent, null, housing);
    expect(device.names(housing)).toEqual(["Rent", "Water"]);
  });

  it("stays in the Budget when it's dropped outside the list", () => {
    holding.lift(device.paper(), phone);
    holding.letGo(true);
    expect(said()).toBe("What’s in the Budget stays in the Budget");
    expect(device.names("expenses")).toEqual(["Phone", "# Housing", "Rent", "Water"]);
  });

  it("stays where it was while the device is offline, which it says", () => {
    device.drop();
    drag(phone, salary);
    expect(kindOf(phone)).toBe(EXPENSE);
    expect(said()).toBe("You’re offline. The Budget can change once you’re back");
  });

  it("isn't the name of a kind, which stays", () => {
    const paper = device.paper();
    expect(holding.canHold(paper, "income")).toBe(false);
    holding.lift(paper, "income");
    expect(holding.held.get()).toBeNull();
  });
});

describe("a held line of any other page", () => {
  it("lands after any of its rows, those shown inside an item included", () => {
    const [trip, tickets] = [newId(), newId()];
    const paper = new Paper(device.home, device.home);
    const itemIn = (itemId: string, parentId: string) =>
      change({ case: "itemCreate", value: { itemId, parentId, position: "V", title: "Trip" } });
    device.make(itemIn(trip, device.home), itemIn(tickets, trip));
    const outer = { id: trip, parentId: device.home, isItem: true };
    expect(paper.landingRows(device.view)).toEqual([outer]);

    paper.unfold(trip);
    const inner = { id: tickets, parentId: trip, isItem: true };
    expect(paper.landingRows(device.view)).toEqual([outer, inner]);
  });
});

describe("a held heading of the Budget", () => {
  it("takes its lines along, and none of the next kind's", () => {
    holding.lift(device.paper(), housing);
    expect(holding.held.get()?.ids).toEqual([housing, rent, water]);
    holding.stop();

    drag(housing, "expenses");
    expect(device.names("expenses")).toEqual(["# Housing", "Rent", "Water", "Phone"]);
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("3 lines moved");
  });

  it("takes them into another kind, and Undo puts them all back", () => {
    holding.lift(device.paper("expenses"), housing);
    holding.letGo(false);
    holding.send("subscriptions");
    expect(device.names("subscriptions")).toEqual(["Gym", "# Housing", "Rent", "Water"]);
    expect([rent, water].map(kindOf)).toEqual([SUBSCRIPTION, SUBSCRIPTION]);
    expect(device.names("expenses")).toEqual(["Phone"]);
    expect(said()).toBe("3 lines are in Subscriptions");

    messages.take();
    expect(device.names("subscriptions")).toEqual(["Gym"]);
    expect(device.names("expenses")).toEqual(["Phone", "# Housing", "Rent", "Water"]);
  });
});

describe("a line moved while a draft is open", () => {
  it("moves in the draft, reads as moved, and stays put in the plan", () => {
    device.draft();
    drag(phone, salary);
    expect(kindOf(phone)).toBe(INCOME);
    const now = budgetOf(device.view, today);
    expect(now && rowFacts(now, phone, "budget")?.from).toBe("Expenses");
    expect(device.view.asPlanned.item(phone)?.budget?.kind).toBe(EXPENSE);
  });

  it("has nothing to do with the lines that the draft takes out", () => {
    device.draft();
    takesOut(rent);
    expect(landingIds("expenses")).toEqual([phone, housing, water]);
    expect(holding.canHold(device.paper(), rent)).toBe(false);
    holding.lift(device.paper(), housing);
    expect(holding.held.get()?.ids).toEqual([housing, water]);
  });
});

describe("chosen lines of the Budget", () => {
  it("move up and down in their kind, and go inside nothing", () => {
    choose(phone);
    expect(holding.can).toEqual({ up: false, down: true, inside: false, out: false, send: true });
    holding.step("down");
    expect(device.names("expenses")).toEqual(["# Housing", "Phone", "Rent", "Water"]);
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("“Phone” moved down");

    choose(water);
    expect(holding.can).toMatchObject({ up: true, down: false });
    holding.step("up");
    expect(device.names("expenses")).toEqual(["# Housing", "Phone", "Water", "Rent"]);
  });

  it("stay under the heading whose page they're on", () => {
    holding.lift(device.paper(housing), water);
    holding.letGo(false);
    holding.step("up");
    expect(device.names(housing)).toEqual(["Water", "Rent"]);
    expect(holding.can).toMatchObject({ up: false, down: true });
  });

  it("go to a kind together, after its last line outside a heading", () => {
    choose(salary, gym);
    holding.sending.set(true);
    holding.send("expenses");
    expect(device.names("expenses")).toEqual([
      ...["Phone", "Salary", "Gym"],
      ...["# Housing", "Rent", "Water"],
    ]);
    expect(said()).toBeUndefined();
    expect(spoken()).toBe("2 lines are in Expenses");
    expect(holding.chosen.get()).toBeNull();
  });

  it("are deleted together, and Undo puts them back", () => {
    choose(phone, gym);
    holding.delete();
    expect(device.names()).toEqual(["Salary", "# Housing", "Rent", "Water", "Fuel"]);
    expect(said()).toBe("2 lines deleted");

    messages.take();
    expect(device.names("expenses")).toEqual(["Phone", "# Housing", "Rent", "Water"]);
    expect(device.names("subscriptions")).toEqual(["Gym"]);
  });

  it("change nothing when they're sent to the kind they're in", () => {
    choose(water);
    holding.send("expenses");
    expect(device.names("expenses")).toEqual(["Phone", "# Housing", "Rent", "Water"]);
    expect(said()).toBeUndefined();
  });
});
