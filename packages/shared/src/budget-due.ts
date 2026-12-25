import { everyBudgetKind } from "./budget-item";
import { workOutDebt } from "./budget-plan";
import { type Clock, type DatedHousehold, type DatedItem, datesOfItem } from "./days";
import { wasPaidOffBefore } from "./debt";
import { BudgetKind, type DebtStatement } from "./gen/foyer/documents/v1/budget_pb";
import { byPosition } from "./order";

/** A date something in the Budget is due on, and whether it's a Debt paid off before that month,
 *  which comes to nothing. */
export type DueDate = DatedItem & { isPaidOff: boolean };

/** Every date the Budget's items are due on from a day to another, by date and then in the Budget's
 *  order, and what they come to: of one kind, or of all that goes out. A bill paid by hand is there
 *  as on the calendar, and a Debt paid automatically isn't once it's paid off. */
export function dueBetween(
  budget: DatedHousehold,
  statements: Iterable<DebtStatement>,
  clock: Clock,
  { from, to, kind }: { from: string; to: string; kind?: BudgetKind | undefined },
): { dates: DueDate[]; sum: number } {
  const ofDebts = [...statements];
  const items = [...budget.items].sort(byPosition);
  const kinds = everyBudgetKind.filter((each) =>
    kind === undefined ? each !== BudgetKind.INCOME : each === kind,
  );
  const dates = kinds
    .flatMap((each) => items.filter((item) => item.budget?.kind === each))
    .flatMap((item) => {
      const isDebt = item.budget?.kind === BudgetKind.DEBT;
      const worked = isDebt ? workOutDebt(item, ofDebts, clock.today) : null;
      return datesOfItem(budget, clock, item, from, to)
        .map((date) => ({ ...date, isPaidOff: wasPaidOffBefore(worked, date.first) }))
        .filter(({ isPaidOff }) => item.task || !isPaidOff);
    })
    .sort((one, other) => (one.first < other.first ? -1 : one.first > other.first ? 1 : 0));
  const sum = dates.reduce(
    (all, { item, isPaidOff }) => all + (isPaidOff ? 0 : Number(item.budget?.amount ?? 0n)),
    0,
  );
  return { dates, sum };
}
