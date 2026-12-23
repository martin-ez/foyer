import type { DebtStatement } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type {
  BudgetDraft,
  BudgetDraftChange,
  BudgetVersion,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import type { Member } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import type { Drawing } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import type { Item, Occurrence, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { SpacePosition } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { pullRows } from "../documents/rows";

/** Everything a member's device gets from the new store when it first opens, which is what the
 *  checks compare with today's, but for ink's strokes and pictures' files. */
export class Received {
  currency = "";
  readonly members = new Map<string, Member>();
  readonly items = new Map<string, Item>();
  readonly lines = new Map<string, Line>();
  readonly ticks = new Map<string, Tick>();
  readonly occurrences: Occurrence[] = [];
  readonly positions: SpacePosition[] = [];
  readonly statements = new Map<string, DebtStatement>();
  readonly drafts = new Map<string, BudgetDraft>();
  readonly draftChanges = new Map<string, BudgetDraftChange>();
  readonly versions = new Map<string, BudgetVersion>();
  readonly drawings = new Map<string, Drawing>();

  constructor(sql: SqlStorage, memberId: string) {
    let cursor = 0;
    for (let done = false; !done; ) {
      const pulled = pullRows(sql, memberId, { cursor });
      for (const { row } of pulled.rows) this.#take(row);
      cursor = Number(pulled.cursor);
      done = pulled.done;
    }
  }

  /** The ids of everything in it. */
  ids(): Set<string> {
    const { members, items, lines, ticks, statements, drafts, draftChanges, versions } = this;
    const all = [members, items, lines, ticks, statements, drafts, draftChanges, versions];
    const pictures = [...lines.values()].flatMap(({ picture }) => picture?.pictureId ?? []);
    return new Set([
      ...[...all, this.drawings].flatMap((things) => [...things.keys()]),
      ...pictures,
    ]);
  }

  /** An item's own lines, in the order its document shows them. */
  linesIn(parentId: string): Line[] {
    return [...this.lines.values()]
      .filter((line) => line.parentId === parentId)
      .sort((a, b) =>
        a.position < b.position || (a.position === b.position && a.id < b.id) ? -1 : 1,
      );
  }

  #take(row: ReturnType<typeof pullRows>["rows"][number]["row"]): void {
    switch (row.case) {
      case "household":
        this.currency = row.value.currency;
        return;
      case "member":
        this.members.set(row.value.id, row.value);
        return;
      case "item":
        this.items.set(row.value.id, row.value);
        return;
      case "line":
        this.lines.set(row.value.id, row.value);
        return;
      case "tick":
        this.ticks.set(row.value.id, row.value);
        return;
      case "occurrence":
        this.occurrences.push(row.value);
        return;
      case "spacePosition":
        this.positions.push(row.value);
        return;
      case "debtStatement":
        this.statements.set(row.value.id, row.value);
        return;
      case "budgetDraft":
        this.drafts.set(row.value.id, row.value);
        return;
      case "budgetDraftChange":
        this.draftChanges.set(row.value.id, row.value);
        return;
      case "budgetVersion":
        this.versions.set(row.value.id, row.value);
        return;
      case "drawing":
        this.drawings.set(row.value.id, row.value);
        return;
    }
  }
}
