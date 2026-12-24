import { env, runDurableObjectAlarm } from "cloudflare:test";
import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared/documents";
import type { DebtStatement } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import {
  ChangeSchema,
  PushReplySchema,
  PushSchema,
} from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import type {
  BudgetDraft,
  BudgetDraftChange,
  BudgetVersion,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import type {
  GoogleConnection,
  OtherCalendar,
  OtherEvent,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import type { Household, Member } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import type { Drawing } from "@foyer/shared/gen/foyer/documents/v1/ink_pb";
import type { Item, Occurrence, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type Line, LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import {
  type Ink,
  InkSchema,
  type PullReply,
  PullReplySchema,
  PullSchema,
  type Row,
  RowKind,
} from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import type { SpaceKind, SpacePosition } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { expect } from "vitest";

/** What a change does, as tests write it. */
export type ChangeInit = NonNullable<MessageInitShape<typeof ChangeSchema>["change"]>;

/** The new store of the household the tests use. */
export function theStore() {
  return env.DOCUMENTS.getByName("household");
}

/** Runs the store's alarm, as a day later does. */
export async function runAlarm(): Promise<boolean> {
  return runDurableObjectAlarm(theStore());
}

const devices: Device[] = [];

/** Joins a member and gives them a device, which has downloaded everything they see. */
export async function join(name: string, id = newId()): Promise<Device> {
  const member = { id, name };
  await theStore().join(member);
  const device = new Device(member.id);
  devices.push(device);
  await device.sync();
  return device;
}

/** Checks that every device, once it syncs, holds just what a new one of the same member
 *  downloads, and forgets them. */
export async function checkDevices(): Promise<void> {
  for (const device of devices.splice(0)) {
    await device.sync();
    const fresh = new Device(device.memberId);
    await fresh.sync();
    expect(device.holds()).toEqual(fresh.holds());
  }
}

/** A member's device, which keeps a copy of what the store sends it, as an app does. */
export class Device {
  readonly items = new Map<string, Item>();
  readonly lines = new Map<string, Line>();
  readonly ticks = new Map<string, Tick>();
  /** The dates changed on their own, by their item's id and their day. */
  readonly occurrences = new Map<string, Occurrence>();
  readonly spacePositions = new Map<string, SpacePosition>();
  readonly statements = new Map<string, DebtStatement>();
  readonly drafts = new Map<string, BudgetDraft>();
  readonly draftChanges = new Map<string, BudgetDraftChange>();
  readonly versions = new Map<string, BudgetVersion>();
  readonly drawings = new Map<string, Drawing>();
  readonly members = new Map<string, Member>();
  readonly googleConnections = new Map<string, GoogleConnection>();
  readonly otherCalendars = new Map<string, OtherCalendar>();
  readonly otherEvents = new Map<string, OtherEvent>();
  /** Who deleted what this device saw go, by its id. */
  readonly deletedBy = new Map<string, string>();
  household: Household | undefined;
  #cursor = 0n;

  /** A device of a member of the household the tests use, or of another. */
  constructor(
    readonly memberId: string,
    readonly store = theStore(),
  ) {}

  /** Sends changes to make in order, each on its own, and gives why each was refused, or null. */
  async make(...changes: ChangeInit[]): Promise<(string | null)[]> {
    return this.#push(changes.map((change) => ({ change })));
  }

  /** Sends changes as one action, and gives why each was refused, or null. */
  async makeTogether(...changes: ChangeInit[]): Promise<(string | null)[]> {
    const actionId = newId();
    return this.#push(changes.map((change) => ({ change, actionId })));
  }

  /** Sends a change made at a time, and gives why it was refused, or null. */
  async makeAt(at: number, change: ChangeInit): Promise<string | null> {
    const [refused] = await this.#push([{ change, at: timestampFromMs(at) }]);
    return refused ?? null;
  }

  /** Downloads what changed, and everything in a space that was shared since the last time. */
  async sync(): Promise<void> {
    const since = this.#cursor;
    const held = new Set(this.items.keys());
    this.#cursor = await this.#pullAll(since, "");
    for (const { id, space } of this.items.values()) {
      if (space && space.sharedSeq > since && !held.has(id)) await this.#pullAll(0n, id);
    }
  }

  /** One reply to a pull. */
  async pull(cursor: bigint, spaceId = ""): Promise<PullReply> {
    const pull = toBinary(PullSchema, create(PullSchema, { cursor, spaceId }));
    return fromBinary(PullReplySchema, await this.store.pull(this.memberId, pull));
  }

  /** The ink stored in an item's document. */
  async ink(itemId: string): Promise<Ink> {
    return fromBinary(InkSchema, await this.store.ink(this.memberId, itemId));
  }

  /** The id of the member's Inbox, of the Budget, or of a space by its name. */
  space(named: SpaceKind.INBOX | SpaceKind.BUDGET | string): string {
    const found = [...this.items.values()].find(({ title, space }) =>
      typeof named === "string" ? space && title === named : space?.kind === named,
    );
    if (!found) throw new Error(`This device has no space “${named}”.`);
    return found.id;
  }

  /** The ids of the rows of a document, in order. */
  rowsOf(parentId: string): string[] {
    return [...this.items.values(), ...this.lines.values()]
      .filter((row) => row.parentId === parentId && row.position !== "")
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
      .map(({ id }) => id);
  }

  /** Whether the device has an item or a line. */
  has(id: string): boolean {
    return this.items.has(id) || this.lines.has(id);
  }

  /** Everything the device holds, to compare with another's. */
  holds() {
    const sorted = <Value>(rows: Map<string, Value>) =>
      [...rows].sort(([a], [b]) => (a < b ? -1 : 1));
    return {
      household: this.household,
      members: sorted(this.members),
      items: sorted(this.items),
      lines: sorted(this.lines),
      ticks: sorted(this.ticks),
      occurrences: sorted(this.occurrences),
      spacePositions: sorted(this.spacePositions),
      statements: sorted(this.statements),
      drafts: sorted(this.drafts),
      draftChanges: sorted(this.draftChanges),
      versions: sorted(this.versions),
      drawings: sorted(this.drawings),
      googleConnections: sorted(this.googleConnections),
      otherCalendars: sorted(this.otherCalendars),
      otherEvents: sorted(this.otherEvents),
    };
  }

  async #push(changes: MessageInitShape<typeof ChangeSchema>[]): Promise<(string | null)[]> {
    const made = changes.map((change) =>
      create(ChangeSchema, { changeId: newId(), at: timestampFromMs(Date.now()), ...change }),
    );
    const push = toBinary(PushSchema, create(PushSchema, { changes: made }));
    const { results } = fromBinary(PushReplySchema, await this.store.push(this.memberId, push));
    return results.map(({ result }) => (result.case === "refused" ? result.value : null));
  }

  async #pullAll(from: bigint, spaceId: string): Promise<bigint> {
    let cursor = from;
    for (let done = false; !done; ) {
      const reply = await this.pull(cursor, spaceId);
      for (const { row } of reply.rows) this.#take(row);
      cursor = reply.cursor;
      done = reply.done;
    }
    return cursor;
  }

  #take(row: Row["row"]): void {
    switch (row.case) {
      case "household":
        this.household = row.value;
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
        this.occurrences.set(`${row.value.itemId} ${row.value.occurrence}`, row.value);
        return;
      case "spacePosition":
        this.spacePositions.set(row.value.spaceId, row.value);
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
      case "googleConnection":
        this.googleConnections.set(row.value.memberId, row.value);
        return;
      case "otherCalendar":
        this.otherCalendars.set(row.value.id, row.value);
        return;
      case "otherEvent":
        this.otherEvents.set(row.value.id, row.value);
        return;
      case "gone":
        this.#lose(row.value.kind, row.value.id, row.value.deletedBy);
        return;
    }
  }

  #lose(kind: RowKind, id: string, deletedBy: string): void {
    if (deletedBy !== "") this.deletedBy.set(id, deletedBy);
    if (kind === RowKind.LINE) this.lines.delete(id);
    if (kind === RowKind.TICK) this.ticks.delete(id);
    if (kind === RowKind.DEBT_STATEMENT) this.statements.delete(id);
    if (kind === RowKind.BUDGET_DRAFT) this.drafts.delete(id);
    if (kind === RowKind.BUDGET_DRAFT_CHANGE) this.draftChanges.delete(id);
    if (kind === RowKind.GOOGLE_CONNECTION) this.googleConnections.delete(id);
    if (kind === RowKind.OTHER_EVENT) this.otherEvents.delete(id);
    if (kind === RowKind.OTHER_CALENDAR) {
      this.otherCalendars.delete(id);
      for (const event of this.otherEvents.values()) {
        if (event.calendarId === id) this.otherEvents.delete(event.id);
      }
    }
    if (kind !== RowKind.ITEM) return;
    const lost = new Set([id]);
    if (this.items.get(id)?.space) {
      for (const item of this.items.values()) if (item.spaceId === id) lost.add(item.id);
      for (const line of this.lines.values()) if (line.spaceId === id) this.lines.delete(line.id);
      for (const drawing of this.drawings.values()) {
        if (drawing.spaceId === id) this.drawings.delete(drawing.id);
      }
    }
    for (const lostId of lost) this.items.delete(lostId);
    for (const each of [this.ticks, this.occurrences, this.statements, this.drawings]) {
      for (const [key, { itemId }] of each) if (lost.has(itemId)) each.delete(key);
    }
  }
}

type ValuesOf<Case extends ChangeInit["case"]> = Omit<
  Extract<ChangeInit, { case: Case }>["value"] & object,
  "$typeName"
>;

/** A change of a kind, with its values. */
export function change<Case extends NonNullable<ChangeInit["case"]>>(
  kind: Case,
  value: ValuesOf<Case>,
): ChangeInit {
  return { case: kind, value } as ChangeInit;
}

/** Makes an item in a document, at the end unless it says where. */
export function itemCreate(
  itemId: string,
  parentId: string,
  values: ValuesOf<"itemCreate"> = {},
): ChangeInit {
  return change("itemCreate", { itemId, parentId, title: "Bins", ...values });
}

/** Adds a line to a document, of text at the end unless it says otherwise. */
export function lineCreate(
  lineId: string,
  parentId: string,
  text: string,
  values: ValuesOf<"lineCreate"> = {},
): ChangeInit {
  return change("lineCreate", { lineId, parentId, text, kind: LineKind.TEXT, ...values });
}

/** Makes a space, shared with everyone unless it says not to be. */
export async function makeSpace(device: Device, name: string, shared = true): Promise<string> {
  const spaceId = newId();
  const made = [change("spaceCreate", { spaceId, name, colour: "moss" })];
  if (shared) made.push(change("spaceSetShared", { spaceId, shared }));
  expect(await device.make(...made)).toEqual(made.map(() => null));
  await device.sync();
  return spaceId;
}

/** A JPEG of a size in pixels, with nothing in it, that takes some bytes. */
export function jpeg(width: number, height: number, bytes = 64): Uint8Array {
  const file = new Uint8Array(bytes);
  file.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff]);
  file.set([width >> 8, width & 0xff], 9);
  file.set([0xff, 0xd9], bytes - 2);
  return file;
}
