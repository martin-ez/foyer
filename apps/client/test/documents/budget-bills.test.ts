import {
  changeDue,
  changePaidByHand,
  changeTick,
  datesBetween,
  onToday,
} from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayFacts } from "../../src/documents/calendar/day-facts";
import { clock } from "../../src/documents/household/clock";
import { datedFacts } from "../../src/documents/household/item-facts";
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
const listed = () =>
  onToday(device.view, clock.get()).map((date) =>
    datedFacts(device.view, date, { clock: clock.get(), day: clock.get().today }),
  );

describe("bills on Today and the calendar", () => {
  it("are what's paid by hand and due, with the amount, and nothing paid automatically", () => {
    add("Rent", 2100_00, today, true);
    add("Phone", 85_00, today, false);
    add("Water", 90_00, "2026-12-28", true);

    expect(listed()).toMatchObject([
      {
        name: "Rent",
        amount: "$2,100",
        details: { often: "every month", space: { name: "Budget" } },
      },
    ]);
    const coming = datesBetween(device.view, clock.get(), today, "2026-12-31");
    expect(coming.map(({ first, item }) => [first, item.title])).toEqual([
      [today, "Rent"],
      ["2026-12-28", "Water"],
    ]);
  });

  it("are among the tasks of the day they're due, there to tick", () => {
    const rent = add("Rent", 2100_00, "2027-01-01", true);
    add("Gym", 36_99, "2027-01-01", false);
    const on = (day: string) => dayFacts(device.view, clock.get(), day);
    expect(on("2027-01-01")).toMatchObject({ tasks: 1, toDo: 1, names: [], hours: [] });

    device.make(changeTick(rent().id, "2027-01-01", true, today));

    expect(rent().when?.starts).toBe("2027-02-01");
    expect(on("2027-01-01")).toMatchObject({ tasks: 1, toDo: 0 });
    expect(on("2027-02-01")).toMatchObject({ tasks: 1, toDo: 1 });
  });

  it("stay ticked until the day is over, though the due date moves on", () => {
    const rent = add("Rent", 2100_00, "2026-12-20", true);
    expect(listed()).toMatchObject([{ name: "Rent", tickedBy: null }]);
    device.make(changeTick(rent().id, "2026-12-20", true, today));

    expect(rent().when?.starts).toBe("2027-01-20");
    expect(listed()).toMatchObject([{ name: "Rent", tickedBy: device.alex }]);
    clock.set({ ...clock.get(), today: "2026-12-23" });
    expect(listed()).toEqual([]);
  });
});
