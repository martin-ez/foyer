import {
  type BudgetOften,
  change,
  changeAmount,
  changeOften,
  newBudgetHeading,
  newBudgetItem,
  newId,
} from "@foyer/shared/documents";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { budgetOf, rowsOfKind } from "../../src/documents/budget/budget-now";
import { BudgetPaper } from "../../src/documents/budget/budget-paper";
import { PretendDevice, today } from "./pretend-device";

export { today } from "./pretend-device";

/** Alex's device, open on a household's Budget. */
export class PretendBudget extends PretendDevice {
  constructor(currency = "USD") {
    super("/new/budget", currency);
  }

  /** Adds a budget item at the end of its kind, and gives its id. */
  item(kind: BudgetKind, title: string, amount = 0, often: BudgetOften = "monthly"): string {
    const { id, changes } = newBudgetItem(this.#section(kind), this.#lastOf(kind), today, title);
    this.make(...changes);
    const item = this.view.item(id);
    this.make(...changeAmount(id, amount), ...(item ? changeOften(item, often, today) : []));
    return id;
  }

  /** Adds a heading at the end of a kind, and gives its id. */
  heading(kind: BudgetKind, text: string): string {
    const { id, changes } = newBudgetHeading(this.#section(kind), null, text);
    this.make(...changes);
    return id;
  }

  /** Starts a draft and opens it. */
  draft(name = "Tighter"): string {
    const draftId = newId();
    this.make(change({ case: "draftCreate", value: { draftId, name } }));
    this.household.openDraft(draftId);
    return draftId;
  }

  /** A page of the Budget to write on. */
  paper(pageId = "budget"): BudgetPaper {
    return new BudgetPaper(this.budget, pageId);
  }

  /** The names of what a page of the Budget lists, in order. */
  names(pageId = "budget"): string[] {
    return this.paper(pageId)
      .rows(this.view)
      .map(({ row }) => (row.is === "item" ? row.item.title : `# ${row.line.text}`));
  }

  #section(kind: BudgetKind) {
    const now = budgetOf(this.view, today);
    if (!now) throw new Error("There's no Budget.");
    return rowsOfKind(now, kind);
  }

  #lastOf(kind: BudgetKind) {
    return this.#section(kind).rows.at(-1)?.id ?? null;
  }
}
