import { create } from "@bufbuild/protobuf";
import { BudgetKind, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { describe, expect, it } from "vitest";
import { billsInOrder, currencySymbol, describeAmount, isBill } from "../src/budget/bills";

const budget = "019a8f4e-5c00-7000-8000-0000000000a4";

function item(id: string, fields: Parameters<typeof create<typeof ItemSchema>>[1] = {}) {
  return create(ItemSchema, {
    id,
    kind: ItemKind.BUDGET,
    spaceId: budget,
    budgetKind: BudgetKind.EXPENSE,
    paidByHand: true,
    position: "V",
    ...fields,
  });
}

describe("isBill", () => {
  it("takes a budget item paid by hand, and nothing else", () => {
    expect(isBill(item("a"))).toBe(true);
    expect(isBill(item("b", { paidByHand: false }))).toBe(false);
    expect(isBill(item("c", { kind: ItemKind.TASK }))).toBe(false);
  });
});

describe("billsInOrder", () => {
  it("gives a space's bills paid by hand by their kinds' order, then by position", () => {
    const items = [
      item("a", { budgetKind: BudgetKind.SUBSCRIPTION }),
      item("b", { budgetKind: BudgetKind.DEBT, position: "W" }),
      item("c", { budgetKind: BudgetKind.DEBT, position: "V" }),
      item("d", { budgetKind: BudgetKind.EXPENSE }),
      item("e", { paidByHand: false }),
      item("f", { spaceId: "019a8f4e-5c00-7000-8000-0000000000a1" }),
    ];

    expect(billsInOrder(budget, items).map(({ id }) => id)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("describeAmount", () => {
  it("says an amount in its currency, with its fraction only when there is one", () => {
    expect(describeAmount(12000n, "USD", "en-US")).toBe("$120");
    expect(describeAmount(210000n, "USD", "en-US")).toBe("$2,100");
    expect(describeAmount(1250n, "USD", "en-US")).toBe("$12.50");
  });

  it("counts minor units as the currency does", () => {
    expect(describeAmount(1500n, "JPY", "en-US")).toBe("¥1,500");
  });

  it("writes an amount as the place's people write money", () => {
    expect(describeAmount(123456n, "EUR", "de-DE")).toBe("1.234,56\u00a0€");
  });

  it("says a hundredth of the amount with no symbol until the household has a currency", () => {
    expect(describeAmount(12000n, "", "en-US")).toBe("120");
    expect(describeAmount(1250n, "", "en-US")).toBe("12.50");
  });

  it("says a hundredth of the amount with no symbol for a code that isn't a currency's", () => {
    expect(describeAmount(12000n, "dollars", "en-US")).toBe("120");
  });
});

describe("currencySymbol", () => {
  it("gives the currency's symbol, and whether the place writes it before the amount", () => {
    expect(currencySymbol("USD", "en-US")).toEqual({ symbol: "$", before: true });
    expect(currencySymbol("EUR", "de-DE")).toEqual({ symbol: "€", before: false });
  });

  it("gives none until the household has a currency", () => {
    expect(currencySymbol("", "en-US")).toBeNull();
  });
});
