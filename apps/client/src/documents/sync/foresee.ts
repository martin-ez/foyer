import { clone, create, type DescMessage, type MessageShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  afterTick,
  beforeTick,
  type ChangeValue,
  currentOccurrence,
  dayOf,
  positionAtEnd,
  type SeriesHistory,
  textOf,
  titleAndRest,
  turnsIntoText,
} from "@foyer/shared/documents";
import {
  type Item,
  ItemSchema,
  type Occurrence,
  OccurrenceSchema,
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
import { holdsOf, type KeptAt, occurrenceId, type Rows, RowsEditor, rowsWithin } from "./rows";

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
        const offTheRows = position === "" && values.when !== undefined && !values.budget;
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
        if (!item) return;
        const joinsTheRows = !when && item.position === "" && !item.space;
        const position = joinsTheRows ? this.#position(item.parentId, "") : item.position;
        this.#setItem(itemId, { when, position });
        return;
      }
      case "itemSetRepeat": {
        const { itemId, repeat, repeatFrom } = change.value;
        const from = repeat === "" ? RepeatFrom.UNSPECIFIED : repeatFrom;
        this.#setItem(itemId, { repeat, repeatFrom: from });
        return;
      }
      case "itemSetIcon":
        this.#setItem(change.value.itemId, { icon: change.value.icon });
        return;
      case "itemTick": {
        const { tickId, itemId, occurrence, today } = change.value;
        const item = this.#item(itemId);
        if (!item || this.#tickOf(itemId, occurrence)) return;
        const doneAt = timestampFromMs(at);
        const doneBy = this.#memberId;
        const tick = create(TickSchema, { id: tickId, itemId, occurrence, doneBy, doneAt });
        this.#editor.set("tick", tickId, tick);
        if (item.repeat === "") return;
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
        if (item.repeat === "" || !when || occurrence === "") return;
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
        const values = { id: spaceId, spaceId, title: name.trim(), space };
        const made = { createdBy: this.#memberId, createdAt: timestampFromMs(at) };
        this.#editor.set("item", spaceId, create(ItemSchema, { ...values, ...made }));
        return;
      }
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
        if (household && paint) this.#editor.setHousehold({ ...household, paint });
        return;
      }
    }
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

function changed<Schema extends DescMessage>(
  schema: Schema,
  message: MessageShape<Schema>,
  values: Partial<MessageShape<Schema>>,
): MessageShape<Schema> {
  return Object.assign(clone(schema, message), values);
}
