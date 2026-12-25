import { change, changeOwed } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { debtOf } from "../src/budget/budget-now";
import { messages } from "../src/frame/messages";
import { PretendBudget, today } from "./pretend-budget";

let device: PretendBudget;
let card: string;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
  card = device.item(BudgetKind.DEBT, "Credit card", 250_00);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const statement = () => {
  const item = device.found(card);
  if (!item) throw new Error("There's no card.");
  return debtOf(device.view, item, today).statement;
};
const owed = () => {
  const { balance } = statement() ?? {};
  return balance === undefined ? null : Number(balance);
};
const kept = () => device.view.rows.debtStatement.size;

function sets(balance: number) {
  vi.advanceTimersByTime(1_000);
  const item = device.found(card);
  if (!item) throw new Error("There's no card.");
  const all = device.view.rows.debtStatement.values();
  device.editor.make(...changeOwed(item, all, { balance }, today).changes);
}

function takesBackStatement() {
  vi.advanceTimersByTime(1_000);
  const statementId = statement()?.id ?? "";
  device.editor.make(change({ case: "debtDeleteStatement", value: { statementId } }));
}

function undo() {
  vi.advanceTimersByTime(1_000);
  device.editor.takeBack();
  return owed();
}

describe("undoing after taking back a Debt's statement", () => {
  it("brings the statement back, and then takes away what set it", () => {
    sets(4000_00);
    takesBackStatement();
    expect(owed()).toBeNull();

    expect(undo()).toBe(4000_00);
    expect(undo()).toBeNull();
    expect(kept()).toBe(0);
    expect(device.editor.canTakeBack.get()).toBe(false);
  });

  it("goes back through a statement set after another", () => {
    sets(4000_00);
    sets(3500_00);
    takesBackStatement();
    expect(owed()).toBe(4000_00);

    expect(undo()).toBe(3500_00);
    expect(undo()).toBe(4000_00);
    expect(undo()).toBeNull();
    expect(kept()).toBe(0);
  });

  it("goes back through both when both were taken back", () => {
    sets(4000_00);
    sets(3500_00);
    takesBackStatement();
    takesBackStatement();
    expect(owed()).toBeNull();

    expect(undo()).toBe(4000_00);
    expect(undo()).toBe(3500_00);
    expect(undo()).toBe(4000_00);
    expect(undo()).toBeNull();
    expect(kept()).toBe(0);
  });

  it("works when the statement was taken back again after coming back", () => {
    sets(4000_00);
    takesBackStatement();
    expect(undo()).toBe(4000_00);
    takesBackStatement();
    expect(owed()).toBeNull();

    expect(undo()).toBe(4000_00);
    expect(undo()).toBeNull();
    expect(kept()).toBe(0);
  });
});

describe("undoing a Debt's statement that someone else took back since", () => {
  it("changes nothing, and says so", () => {
    sets(4000_00);
    const statementId = statement()?.id ?? "";
    device.make(change({ case: "debtDeleteStatement", value: { statementId } }));
    const { waiting } = device;

    expect(undo()).toBeNull();
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()?.words).toContain("changed since");
  });
});

describe("undoing taking back a statement once someone else deleted its Debt", () => {
  it("changes nothing, and says so", () => {
    sets(4000_00);
    takesBackStatement();
    device.make(change({ case: "delete", value: { id: card } }));
    const { waiting } = device;

    device.editor.takeBack();

    expect(kept()).toBe(0);
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()?.words).toContain("changed since");
  });
});
