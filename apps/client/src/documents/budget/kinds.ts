import { everyBudgetKind } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Hue } from "../design/colours";

/** The id of the Budget's page. */
export const budgetPageId = "budget";

/** What the Budget calls a kind of its items, the colour it's known by, and the id of its page. */
export type KindFacts = { kind: BudgetKind; id: string; name: string; hue: Hue };

const facts: Record<BudgetKind, Omit<KindFacts, "kind">> = {
  [BudgetKind.UNSPECIFIED]: { id: "", name: "", hue: "ochre" },
  [BudgetKind.INCOME]: { id: "income", name: "Income", hue: "sage" },
  [BudgetKind.EXPENSE]: { id: "expenses", name: "Expenses", hue: "terracotta" },
  [BudgetKind.DEBT]: { id: "debt", name: "Debt", hue: "berry" },
  [BudgetKind.SUBSCRIPTION]: { id: "subscriptions", name: "Subscriptions", hue: "teal" },
  [BudgetKind.BUDGET]: { id: "budgets", name: "Budgets", hue: "slate" },
};

/** What there's to know of a kind. */
export function factsOfKind(kind: BudgetKind): KindFacts {
  return { kind, ...facts[kind] };
}

/** Every kind, in the order the Budget shows them. */
export const everyKind: readonly KindFacts[] = everyBudgetKind.map(factsOfKind);

/** The kind whose page this is, or null for any other page. */
export function kindAt(pageId: string): KindFacts | null {
  return everyKind.find(({ id }) => id === pageId) ?? null;
}
