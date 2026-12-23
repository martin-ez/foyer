import { changeDue, changePaidByHand, changeTick } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clock } from "../../src/documents/household/clock";
import { itemFacts } from "../../src/documents/household/item-facts";
import { comingDays, onToday } from "../../src/documents/household/today";
import { PretendBudget, today } from "./pretend-budget";

const { EXPENSE } = BudgetKind;

let device: PretendBudget;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

const add = (name: string, amount: number, due: string, byHand: boolean) => {
  const id = device.item(EXPENSE, name, amount);
  const item = () => {
    const found = device.found(id);
    if (!found) throw new Error(`There's no ${name}.`);
    return found;
  };
  device.make(...changePaidByHand(item(), byHand, today));
  device.make(...changeDue(item(), due, today));
  return item;
};
const names = (ids: string[]) => ids.map((id) => device.found(id)?.title);
const listed = (since: number) => names(onToday(device.view, clock.get(), since));

describe("bills on Today and the calendar", () => {
  it("are what's paid by hand and due, with the amount, and nothing paid automatically", () => {
    const rent = add("Rent", 2100_00, today, true);
    add("Phone", 85_00, today, false);
    add("Water", 90_00, "2026-12-28", true);

    expect(listed(0)).toEqual(["Rent"]);
    expect(
      itemFacts(device.view, rent(), { clock: clock.get(), since: 0, list: "today" }),
    ).toMatchObject({
      amount: "$2,100",
      details: { when: "every month", space: { name: "Budget" } },
    });
    const days = comingDays(device.view, clock.get(), "2026-12-31");
    expect(days.map(({ day, ids }) => [day, ...names(ids)])).toEqual([
      [today, "Rent"],
      ["2026-12-28", "Water"],
    ]);
  });

  it("stay until they're ticked, which moves the due date on", () => {
    const rent = add("Rent", 2100_00, "2026-12-20", true);
    expect(listed(0)).toEqual(["Rent"]);
    const opened = Date.now();
    device.make(changeTick(rent().id, "2026-12-20", true, today));

    expect(rent().when?.starts).toBe("2027-01-20");
    expect(listed(opened)).toEqual(["Rent"]);
    expect(itemFacts(device.view, rent(), { clock: clock.get(), since: opened }).tickedBy).toBe(
      device.alex,
    );
    expect(listed(opened + 1)).toEqual([]);
  });
});
