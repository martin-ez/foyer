import { clone, create, type DescMessage, type MessageShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  afterTick,
  asBudgetKind,
  beforeTick,
  budgetItemValue,
  type ChangeValue,
  currentOccurrence,
  dayOf,
  freeSpaceName,
  holdsOf,
  impliedByKind,
  layDraft,
  positionAtEnd,
  type SeriesHistory,
  textOf,
  titleAndRest,
  turnsIntoText,
  wholePaint,
  withSolved,
} from "@foyer/shared";
import {
  type BudgetItem,
  BudgetItemSchema,
  DebtStatementSchema,
} from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  type BudgetDraft,
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  type BudgetDraftItem,
  BudgetDraftItemSchema,
  BudgetDraftLineSchema,
  BudgetDraftSchema,
  type DraftChange,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { PaintSchema } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import {
  type Habit,
  HabitSchema,
  type Item,
  ItemSchema,
  type Occurrence,
  OccurrenceSchema,
  PuzzleSchema,
  RepeatFrom,
  TickSchema,
  WhenSchema,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind, LineSchema } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import {
  SpaceKind,
  SpacePositionSchema,
  SpaceSchema,
} from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import {
  budgetSpaceOf,
  type KeptAt,
  madeSpaces,
  occurrenceId,
  planOf,
  type Rows,
  RowsEditor,
  rowsWithin,
} from "./rows";

const { ADD, REMOVE } = BudgetDraftChangeKind;

/** A change that waits for the household, with when it was made. */
export type Foreseen = { change: ChangeValue; at: number };

/** The rows as they'll be once the household has made these changes, as far as a device can tell.
 *  What an earlier deletion took, by the id of what was deleted, is in `deleted`. */
export function foresee(
  rows: Rows,
  changes: readonly Foreseen[],
  memberId: string,
  deleted: ReadonlyMap<string, KeptAt[]> = new Map(),
): Rows {
  if (changes.length === 0) return rows;
  const foresight = new Foresight(rows, memberId, deleted);
  for (const change of changes) foresight.make(change);
  return foresight.rows;
}

type KeptDraftChange = Pick<BudgetDraftChange, "id" | "draftId" | "targetId" | "change" | "target">;

class Foresight {
  readonly #editor: RowsEditor;
  readonly #memberId: string;
  readonly #deleted: Map<string, KeptAt[]>;

  constructor(rows: Rows, memberId: string, deleted: ReadonlyMap<string, KeptAt[]>) {
    this.#editor = new RowsEditor(rows);
    this.#memberId = memberId;
    this.#deleted = new Map(deleted);
  }

  get rows(): Rows {
    return this.#editor.rows;
  }

  make({ change, at }: Foreseen): void {
    switch (change.case) {
      case "itemCreate": {
        const { itemId, position, repeatFrom, ...values } = change.value;
        const parent = this.#item(change.value.parentId);
        if (!parent || this.#has(itemId)) return;
        const isOfPlace = Boolean(values.budget || values.habit);
        const offTheRows = position === "" && values.when !== undefined && !isOfPlace;
        const item = create(ItemSchema, {
          id: itemId,
          parentId: parent.id,
          spaceId: parent.spaceId,
          position: offTheRows ? "" : this.#position(parent.id, position),
          title: values.title.trim(),
          task: values.task,
          repeat: values.repeat,
          repeatFrom: values.repeat === "" ? RepeatFrom.UNSPECIFIED : repeatFrom,
          seriesId: values.seriesId,
          occurrence: values.occurrence,
          icon: values.icon,
          ...(values.when ? { when: values.when } : {}),
          ...(values.budget ? { budget: values.budget } : {}),
          ...(values.habit ? { habit: values.habit } : {}),
          createdBy: this.#memberId,
          createdAt: timestampFromMs(at),
        });
        this.#editor.set("item", itemId, item);
        if (values.seriesId !== "")
          this.#setOccurrence(values.seriesId, values.occurrence, { skipped: true });
        return;
      }
      case "occurrenceSet": {
        const { itemId, occurrence, when, skipped } = change.value;
        this.#setOccurrence(itemId, occurrence, { skipped, ...(when ? { when } : {}) });
        return;
      }
      case "itemSetTitle": {
        const { itemId, title, keptAsId } = change.value;
        if (this.rows.line.has(keptAsId)) this.#setLine(keptAsId, { text: textOf(title.trim()) });
        else this.#setItem(itemId, { title: title.trim() });
        return;
      }
      case "itemSetTask":
        this.#setItem(change.value.itemId, { task: change.value.task });
        return;
      case "itemSetWhen": {
        const { itemId, when } = change.value;
        const item = this.#item(itemId);
        if (!item || item.habit?.endedAt) return;
        const joinsTheRows = !when && item.position === "" && !item.space;
        const position = joinsTheRows ? this.#position(item.parentId, "") : item.position;
        this.#setItem(itemId, { when, position });
        return;
      }
      case "itemSetRepeat": {
        const { itemId, repeat, repeatFrom } = change.value;
        if (this.#item(itemId)?.habit?.endedAt) return;
        const from = repeat === "" ? RepeatFrom.UNSPECIFIED : repeatFrom;
        this.#setItem(itemId, { repeat, repeatFrom: from });
        return;
      }
      case "itemSetIcon":
        this.#setItem(change.value.itemId, { icon: change.value.icon });
        return;
      case "itemTick": {
        const { tickId, itemId, occurrence, today, solved } = change.value;
        const item = this.#item(itemId);
        if (!item) return;
        const already = this.rows.tick.get(this.#tickOf(itemId, occurrence) ?? "");
        if (already) {
          if (already.solved && solved) {
            const joined = { ...already, solved: withSolved(already.solved, solved) };
            this.#editor.set("tick", already.id, joined);
          }
          return;
        }
        const doneAt = timestampFromMs(at);
        const doneBy = this.#memberId;
        const done = { id: tickId, itemId, occurrence, doneBy, doneAt };
        const tick = create(TickSchema, { ...done, ...(solved ? { solved } : {}) });
        this.#editor.set("tick", tickId, tick);
        if (item.repeat === "" || item.habit) return;
        const history = this.#historyOf(itemId);
        if (currentOccurrence(item, history, today, "UTC")?.occurrence !== occurrence) return;
        const next = afterTick(item, history, occurrence, today);
        if (next) this.#setItem(itemId, { ...next, when: create(WhenSchema, next.when) });
        return;
      }
      case "itemUntick": {
        const { itemId, occurrence } = change.value;
        const tick = this.#tickOf(itemId, occurrence);
        const item = this.#item(itemId);
        if (!tick || !item) return;
        this.#editor.delete("tick", tick);
        const { when } = item;
        if (item.repeat === "" || item.habit || !when || occurrence === "") return;
        const ticked = [...(this.#historyOf(itemId).ticked ?? [])];
        const movedByTick =
          dayOf(when.starts) > occurrence && !ticked.some((day) => day > occurrence);
        if (!movedByTick) return;
        const back = beforeTick({ ...item, when }, occurrence);
        this.#setItem(itemId, { ...back, when: create(WhenSchema, back.when) });
        return;
      }
      case "itemTurnIntoText": {
        const { itemId } = change.value;
        const item = this.rows.item.get(itemId);
        if (!item || !turnsIntoText(item, holdsOf(this.rows, itemId))) return;
        this.#delete(itemId);
        if (item.title === "") return;
        const { id, parentId, spaceId, position, createdBy, createdAt } = item;
        const place = { id, parentId, spaceId, position, createdBy };
        const words = { kind: LineKind.TEXT, text: textOf(item.title) };
        const line = { ...place, ...words, ...(createdAt ? { createdAt } : {}) };
        this.#editor.set("line", id, create(LineSchema, line));
        return;
      }
      case "lineCreate": {
        const { lineId, position, kind, text, picture, budgetKind } = change.value;
        const parent = this.#item(change.value.parentId);
        if (!parent || this.#has(lineId)) return;
        const line = create(LineSchema, {
          id: lineId,
          parentId: parent.id,
          spaceId: parent.spaceId,
          position: this.#position(parent.id, position),
          kind,
          text,
          ...(picture ? { picture } : {}),
          budgetKind,
          createdBy: this.#memberId,
          createdAt: timestampFromMs(at),
        });
        this.#editor.set("line", lineId, line);
        return;
      }
      case "lineSetText": {
        const { lineId, text, keptAsId } = change.value;
        this.#setLine(this.rows.line.has(keptAsId) ? keptAsId : lineId, { text });
        return;
      }
      case "lineSetKind":
        this.#setLine(change.value.lineId, { kind: change.value.kind });
        return;
      case "lineTurnIntoItem": {
        const line = this.rows.line.get(change.value.lineId);
        if (line) this.#turnIntoItem(line, change.value.title.trim(), change.value.task);
        return;
      }
      case "move":
        this.#move(change.value.id, change.value.parentId, change.value.position);
        return;
      case "delete":
        this.#deleted.set(change.value.id, this.#delete(change.value.id));
        return;
      case "restore":
        for (const { kind, key, row } of this.#deleted.get(change.value.id) ?? []) {
          if (!this.rows[kind].has(key)) this.#editor.set(kind, key, row);
        }
        return;
      case "spaceCreate": {
        const { spaceId, name, colour } = change.value;
        if (this.#has(spaceId)) return;
        const ownerId = this.#memberId;
        const space = { kind: SpaceKind.ORDINARY, ownerId, colour, showDone: true };
        const title = freeSpaceName(name.trim(), namesOf(madeSpaces(this.rows)));
        const values = { id: spaceId, spaceId, title, space };
        const made = { createdBy: this.#memberId, createdAt: timestampFromMs(at) };
        this.#editor.set("item", spaceId, create(ItemSchema, { ...values, ...made }));
        return;
      }
      case "spaceSetShared":
        this.#setSpace(change.value.spaceId, { shared: change.value.shared });
        return;
      case "spaceSetColour":
        this.#setSpace(change.value.spaceId, { colour: change.value.colour });
        return;
      case "spaceSetArchived":
        this.#setSpace(change.value.spaceId, { archived: change.value.archived });
        return;
      case "spaceSetShowDone":
        this.#setSpace(change.value.spaceId, { showDone: change.value.showDone });
        return;
      case "spaceSetPosition": {
        const { spaceId, position } = change.value;
        const value = create(SpacePositionSchema, { spaceId, position });
        this.#editor.set("spacePosition", spaceId, value);
        return;
      }
      case "paintSet": {
        const { household } = this.rows;
        const { paint } = change.value;
        if (!household || !paint) return;
        const mixed = create(PaintSchema, wholePaint(paint, household.paint));
        this.#editor.setHousehold({ ...household, paint: mixed });
        return;
      }
      case "habitSetColour":
        this.#setHabit(change.value.itemId, { colour: change.value.colour });
        return;
      case "puzzleSetExplained": {
        const { itemId, name } = change.value;
        const puzzle = this.#item(itemId)?.habit?.puzzle;
        if (!puzzle || puzzle.explained.includes(name)) return;
        const explained = [...puzzle.explained, name];
        this.#setHabit(itemId, { puzzle: create(PuzzleSchema, { explained }) });
        return;
      }
      case "habitSetEnded": {
        const { itemId, ended } = change.value;
        if (!this.#item(itemId)?.habit) return;
        this.#setHabit(itemId, { endedAt: ended ? timestampFromMs(at) : undefined });
        const undated = { when: undefined, repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED };
        if (ended) this.#setItem(itemId, undated);
        return;
      }
      case "budgetSetAmount":
        this.#setBudget(change.value.itemId, { amount: change.value.amount });
        return;
      case "budgetSetKind": {
        const { itemId, kind, due } = change.value;
        const item = this.rows.item.get(itemId);
        if (!item?.budget) return;
        const { task, when, repeat } = asBudgetKind(budgetItemValue(item), kind, due);
        const dated = { when: when ? create(WhenSchema, when) : undefined };
        this.#setItem(itemId, { task, repeat, ...(dated as Pick<Item, "when">) });
        this.#setBudget(itemId, { kind });
        return;
      }
      case "debtSetStatement": {
        const { statementId: id, itemId, on, balance, rate } = change.value;
        const values = { id, itemId, on, balance, ...(rate === undefined ? {} : { rate }) };
        const made = { setBy: this.#memberId, setAt: timestampFromMs(at) };
        const statement = create(DebtStatementSchema, { ...values, ...made });
        this.#editor.set("debtStatement", id, statement);
        return;
      }
      case "debtDeleteStatement":
        this.#editor.delete("debtStatement", change.value.statementId);
        return;
      case "draftCreate":
      case "draftFromVersion": {
        const { draftId: id, name } = change.value;
        const made = { madeBy: this.#memberId, madeAt: timestampFromMs(at) };
        this.#editor.set("budgetDraft", id, create(BudgetDraftSchema, { id, name, ...made }));
        return;
      }
      case "draftRename": {
        const draft = this.#openDraft(change.value.draftId);
        const name = change.value.name.trim();
        if (draft) {
          this.#editor.set("budgetDraft", draft.id, changed(BudgetDraftSchema, draft, { name }));
        }
        return;
      }
      case "draftChange":
        if (this.#openDraft(change.value.draftId)) this.#changeDraft(change.value);
        return;
      case "draftUndoChange": {
        const existing = this.#draftChangeOf(change.value.draftId, change.value.targetId);
        if (existing) this.#takeBack(existing);
        return;
      }
      case "draftUndoStatement": {
        const existing = this.#draftChangeOf(change.value.draftId, change.value.itemId);
        if (existing?.target.case !== "item") return;
        const { statement: _, ...rest } = existing.target.value;
        const value = create(BudgetDraftItemSchema, rest);
        if (existing.change !== ADD && setsNothing(value)) this.#takeBack(existing);
        else this.#keepDraftChange({ ...existing, target: { case: "item", value } });
        return;
      }
      case "draftDiscard": {
        const { draftId } = change.value;
        for (const each of this.rows.budgetDraftChange.values()) {
          if (each.draftId === draftId) this.#editor.delete("budgetDraftChange", each.id);
        }
        this.#editor.delete("budgetDraft", draftId);
        return;
      }
      case "draftApply": {
        const draft = this.#openDraft(change.value.draftId);
        if (draft) this.#applyDraft(draft, change.value.today, at);
        return;
      }
    }
  }

  #setBudget(itemId: string, values: Partial<BudgetItem>): void {
    const budget = this.rows.item.get(itemId)?.budget;
    if (budget) this.#setItem(itemId, { budget: changed(BudgetItemSchema, budget, values) });
  }

  #setHabit(itemId: string, values: Partial<Habit>): void {
    const habit = this.rows.item.get(itemId)?.habit;
    if (habit) this.#setItem(itemId, { habit: changed(HabitSchema, habit, values) });
  }

  #openDraft(id: string): BudgetDraft | null {
    const draft = this.rows.budgetDraft.get(id);
    return draft && !draft.closedAt ? draft : null;
  }

  #draftChangeOf(draftId: string, targetId: string): BudgetDraftChange | null {
    for (const each of this.rows.budgetDraftChange.values()) {
      if (each.draftId === draftId && each.targetId === targetId) return each;
    }
    return null;
  }

  #keepDraftChange({ id, draftId, targetId, change, target }: KeptDraftChange): void {
    const kept = create(BudgetDraftChangeSchema, { id, draftId, targetId, change, target });
    this.#editor.set("budgetDraftChange", id, kept);
  }

  #changeDraft({ draftId, targetId, change: does, target }: DraftChange): void {
    if (target.case === undefined) return;
    const existing = this.#draftChangeOf(draftId, targetId);
    const id = existing?.id ?? `${draftId} ${targetId}`;
    const place = { id, draftId, targetId };
    if (does === REMOVE) {
      if (existing?.change === ADD) this.#takeBack(existing);
      else {
        const nothing: KeptDraftChange["target"] =
          target.case === "item"
            ? { case: "item", value: create(BudgetDraftItemSchema) }
            : { case: "line", value: create(BudgetDraftLineSchema) };
        this.#keepDraftChange({ ...place, change: REMOVE, target: nothing });
      }
      return;
    }
    if (existing?.change === REMOVE) return;
    const change = existing?.change ?? does;
    if (target.case === "item") {
      const before = existing?.target.case === "item" ? existing.target.value : {};
      const item = change === ADD ? undefined : this.rows.item.get(targetId);
      const planned = item?.budget ? budgetItemValue(item) : null;
      const set = valuesSet(target.value);
      const implied = impliedByKind(planned, before, set);
      const value = create(BudgetDraftItemSchema, { ...before, ...set, ...implied });
      this.#keepDraftChange({ ...place, change, target: { case: "item", value } });
      return;
    }
    const before = existing?.target.case === "line" ? existing.target.value : {};
    const { parentId, budgetKind, kind, text, position } = target.value;
    const where = existing ? {} : { parentId, budgetKind };
    const words = valuesSet({ kind, text, position });
    const value = Object.assign(create(BudgetDraftLineSchema, where), before, words);
    this.#keepDraftChange({ ...place, change, target: { case: "line", value } });
  }

  #takeBack({ id, draftId, targetId }: BudgetDraftChange): void {
    this.#editor.delete("budgetDraftChange", id);
    for (const { id: under, draftId: ofDraft, change, target } of [
      ...this.rows.budgetDraftChange.values(),
    ]) {
      const isUnder = target.case === "line" && target.value.parentId === targetId;
      if (ofDraft === draftId && change === ADD && isUnder) {
        this.#editor.delete("budgetDraftChange", under);
      }
    }
  }

  #applyDraft(draft: BudgetDraft, today: string, at: number): void {
    const budget = budgetSpaceOf(this.rows);
    if (!budget) return;
    const plan = planOf(this.rows, budget.id);
    const changes = this.rows.budgetDraftChange.values();
    const laid = layDraft(budget.id, plan, draft.id, changes, today);
    const known = new Set(plan.statements.map(({ id }) => id));
    for (const item of laid.items) {
      if (laid.marks.has(item.id)) this.#editor.set("item", item.id, item);
    }
    for (const line of laid.lines) {
      if (laid.marks.has(line.id)) this.#editor.set("line", line.id, line);
    }
    for (const statement of laid.statements) {
      if (!known.has(statement.id)) this.#editor.set("debtStatement", statement.id, statement);
    }
    for (const [id, mark] of laid.marks) if (mark === "removed") this.#delete(id);
    const closed = changed(BudgetDraftSchema, draft, { closedAt: timestampFromMs(at) });
    this.#editor.set("budgetDraft", draft.id, closed);
  }

  #has(id: string): boolean {
    return this.rows.item.has(id) || this.rows.line.has(id);
  }

  #item(id: string): Item | null {
    const item = this.rows.item.get(id);
    if (item) return item;
    const line = this.rows.line.get(id);
    if (!line) return null;
    const { title, inside } = titleAndRest(line.text, "all");
    this.#turnIntoItem(line, title, false);
    if (inside !== "") {
      const { id: parentId, spaceId, createdBy } = line;
      const place = { parentId, spaceId, position: positionAtEnd([]) };
      const value = { id: `${id} inside`, ...place, kind: LineKind.TEXT, text: inside, createdBy };
      this.#editor.set("line", value.id, create(LineSchema, value));
    }
    return this.rows.item.get(id) ?? null;
  }

  #turnIntoItem(line: Line, title: string, task: boolean): void {
    const { id, parentId, spaceId, position, createdBy, createdAt } = line;
    const place = { id, parentId, spaceId, position, createdBy };
    const item = create(ItemSchema, { ...place, title, task, ...(createdAt ? { createdAt } : {}) });
    this.#editor.delete("line", id);
    this.#editor.set("item", id, item);
  }

  #setItem(id: string, values: Partial<Item>): void {
    const item = this.#item(id);
    if (item) this.#editor.set("item", id, changed(ItemSchema, item, values));
  }

  #setLine(id: string, values: Partial<Line>): void {
    const line = this.rows.line.get(id);
    if (line) this.#editor.set("line", id, changed(LineSchema, line, values));
  }

  #setSpace(id: string, values: Partial<NonNullable<Item["space"]>>): void {
    const space = this.rows.item.get(id)?.space;
    if (space) this.#setItem(id, { space: changed(SpaceSchema, space, values) });
  }

  #position(parentId: string, position: string): string {
    if (position !== "") return position;
    const beside = [...this.rows.item.values(), ...this.rows.line.values()];
    return positionAtEnd(
      beside.filter((row) => row.parentId === parentId).map((row) => row.position),
    );
  }

  #tickOf(itemId: string, occurrence: string): string | null {
    for (const tick of this.rows.tick.values()) {
      if (tick.itemId === itemId && tick.occurrence === occurrence) return tick.id;
    }
    return null;
  }

  #historyOf(itemId: string): SeriesHistory {
    const ofItem = <Row extends { itemId: string }>(rows: ReadonlyMap<string, Row>) =>
      [...rows.values()].filter((row) => row.itemId === itemId);
    return {
      changed: ofItem(this.rows.occurrence),
      ticked: ofItem(this.rows.tick).map(({ occurrence }) => occurrence),
    };
  }

  #setOccurrence(itemId: string, occurrence: string, values: Partial<Occurrence>): void {
    if (!this.#item(itemId)) return;
    const row = Object.assign(create(OccurrenceSchema, { itemId, occurrence }), values);
    this.#editor.set("occurrence", occurrenceId(itemId, occurrence), row);
  }

  #move(id: string, parentId: string, position: string): void {
    const moved = this.rows.item.get(id) ?? this.rows.line.get(id);
    const parent = this.#item(parentId);
    const inside = this.#inside(id);
    if (!moved || !parent || inside.items.includes(parent.id)) return;
    const { spaceId } = parent;
    for (const each of inside.items) this.#setItem(each, { spaceId });
    for (const each of inside.lines) this.#setLine(each, { spaceId });
    const staysOffTheRows = moved.position === "" && position === "";
    const place = {
      parentId: parent.id,
      position: staysOffTheRows ? "" : this.#position(parent.id, position),
    };
    if (this.rows.item.has(id)) this.#setItem(id, place);
    else this.#setLine(id, place);
  }

  #delete(id: string): KeptAt[] {
    const lost = rowsWithin(this.rows, id);
    for (const { kind, key } of lost) this.#editor.delete(kind, key);
    return lost;
  }

  #inside(id: string): { items: string[]; lines: string[] } {
    const inside = rowsWithin(this.rows, id);
    const idsOf = (of: "item" | "line") =>
      inside.filter(({ kind }) => kind === of).map(({ key }) => key);
    return { items: idsOf("item"), lines: idsOf("line") };
  }
}

function valuesSet<Values extends object>(values: Values): Partial<Values> {
  const set = Object.entries(values).filter(
    ([name, value]) => !name.startsWith("$") && value !== undefined,
  );
  return Object.fromEntries(set) as Partial<Values>;
}

function setsNothing(value: BudgetDraftItem): boolean {
  return Object.keys(valuesSet(value)).length === 0;
}

function changed<Schema extends DescMessage>(
  schema: Schema,
  message: MessageShape<Schema>,
  values: Partial<MessageShape<Schema>>,
): MessageShape<Schema> {
  return Object.assign(clone(schema, message), values);
}

function namesOf(items: readonly Item[]): string[] {
  return items.map(({ title }) => title);
}
