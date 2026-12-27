import { create } from "@bufbuild/protobuf";
import { type ChangeValue, change, newId } from "@foyer/shared";
import {
  GoogleConnectionSchema,
  OtherCalendarSchema,
  OtherEventSchema,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { ItemSchema, type When, WhenSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { Clock } from "../src/household/view";
import { HouseholdView } from "../src/household/view";
import { foresee } from "../src/sync/foresee";
import { noRows, RowsEditor } from "../src/sync/rows";

/** Tuesday 22 December 2026, in Madrid. */
export const clock: Clock = { today: "2026-12-22", timeZone: "Europe/Madrid" };

export const me = newId();

type Values<Case extends ChangeValue["case"]> = Partial<
  Omit<Extract<ChangeValue, { case: Case }>["value"], "$typeName">
>;

/** A household as one member sees it, made by changes. */
export class PretendHousehold {
  readonly home = newId();
  readonly habits = newId();
  view = new HouseholdView(noRows);
  #at = Date.UTC(2026, 11, 22, 9);
  #positions = 0;

  constructor() {
    const editor = new RowsEditor(this.view.rows);
    const space = create(SpaceSchema, { kind: SpaceKind.HABITS });
    const habits = { id: this.habits, spaceId: this.habits, space };
    editor.set("item", this.habits, create(ItemSchema, habits));
    this.view = new HouseholdView(editor.rows, this.view);
    this.make(
      change({ case: "spaceCreate", value: { spaceId: this.home, name: "Home", colour: "sage" } }),
    );
  }

  make(...changes: ChangeValue[]): void {
    this.#at += 1000;
    const made = changes.map((each) => ({ change: each, at: this.#at }));
    this.view = new HouseholdView(foresee(this.view.rows, made, me), this.view);
  }

  /** Adds an item, a task in Home unless it says otherwise, and gives its id. */
  item(title: string, values: Values<"itemCreate"> = {}): string {
    const itemId = newId();
    this.#positions += 1;
    const position = `a${String(this.#positions).padStart(3, "0")}z`;
    const place = { parentId: this.home, position };
    this.make(
      change({ case: "itemCreate", value: { itemId, title, task: true, ...place, ...values } }),
    );
    return itemId;
  }

  /** Gives the member their daily puzzle, as everyone has one, and gives its id. */
  puzzle(): string {
    const id = newId();
    const editor = new RowsEditor(this.view.rows);
    const place = { parentId: this.habits, spaceId: this.habits };
    const habit = { colour: "plum", puzzle: {} };
    editor.set("item", id, create(ItemSchema, { id, ...place, habit }));
    this.view = new HouseholdView(editor.rows, this.view);
    return id;
  }

  /** Shows the member another of their Google calendars, with these events. */
  otherCalendar(name: string, events: Record<string, When>): void {
    const calendarId = newId();
    const editor = new RowsEditor(this.view.rows);
    editor.set("otherCalendar", calendarId, create(OtherCalendarSchema, { id: calendarId, name }));
    for (const [title, when] of Object.entries(events)) {
      const id = newId();
      editor.set("otherEvent", id, create(OtherEventSchema, { id, calendarId, title, when }));
    }
    this.view = new HouseholdView(editor.rows, this.view);
  }

  /** Has the month show the events of the member's other calendars, or not. */
  showOthersInMonth(othersInMonth: boolean): void {
    const editor = new RowsEditor(this.view.rows);
    const connection = create(GoogleConnectionSchema, { memberId: me, othersInMonth });
    editor.set("googleConnection", me, connection);
    this.view = new HouseholdView(editor.rows, this.view);
  }

  /** Ticks a task, or one date of it. */
  tick(itemId: string, occurrence = ""): number {
    this.make(
      change({
        case: "itemTick",
        value: { tickId: newId(), itemId, occurrence, today: clock.today },
      }),
    );
    return this.#at;
  }

  /** The titles of items. */
  titles(ids: readonly string[]): string[] {
    return ids.map((id) => this.view.item(id)?.title ?? "?");
  }
}

/** On a day, or from a time to an hour later. */
export function on(day: string, time?: string): When {
  if (!time) return create(WhenSchema, { starts: day });
  const hour = String(Number(time.slice(0, 2)) + 1).padStart(2, "0");
  return create(WhenSchema, {
    starts: `${day}T${time}`,
    ends: `${day}T${hour}${time.slice(2)}`,
    timeZone: "Europe/Madrid",
  });
}

/** From one day to another, both in it. */
export function lasting(first: string, last: string): When {
  return create(WhenSchema, { starts: first, ends: last });
}
