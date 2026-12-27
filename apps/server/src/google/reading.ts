import { create } from "@bufbuild/protobuf";
import { newId, repeatsOn } from "@foyer/shared";
import { DeleteSchema } from "@foyer/shared/gen/foyer/documents/v1/document_pb";
import {
  ItemCreateSchema,
  ItemSetRepeatSchema,
  ItemSetTitleSchema,
  ItemSetWhenSchema,
  OccurrenceSetSchema,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, first, HeldElsewhere, Refusal } from "../act";
import { type GoogleEvent, listEvents, listInstances } from "../google-calendar";
import { createItem, setGoogleDescription, setRepeat, setTitle, setWhen } from "../items";
import { seriesOf, setOccurrence } from "../occurrences";
import { remove } from "../places";
import { nextSeq } from "../spaces";
import { isHabit, positionIn, type StoredItem, setAtOf, storedItem, whenOf } from "../things";
import { type FoyerCalendar, problemIn } from "./calendar";
import type { Copies, Copy } from "./copies";
import {
  dateIn,
  dateOf,
  dayOfInstance,
  type EventPart,
  type EventValues,
  eventFor,
  eventParts,
  firstSeriesIdOf,
  isDateId,
  isUncounted,
  sameEvent,
  samePart,
  timesFrom,
  valuesIn,
  whenIn,
} from "./event";
import { canBeIn, changedDate, dateWanted, ownItemOn } from "./wanted";

const day = 24 * 60 * 60 * 1000;

const furthestNextDate = 2 * 366 * day;

type Next = NonNullable<EventValues["next"]>;

/** Takes what changes in a member's Foyer calendar into the household, as changes of that member's. */
export class Reader {
  readonly #storage: DurableObjectStorage;
  readonly #sql: SqlStorage;
  readonly #copies: Copies;
  readonly #calendar: FoyerCalendar;
  readonly #heldLines: () => ReadonlySet<string>;

  constructor(
    storage: DurableObjectStorage,
    copies: Copies,
    calendar: FoyerCalendar,
    heldLines: () => ReadonlySet<string>,
  ) {
    this.#storage = storage;
    this.#sql = storage.sql;
    this.#copies = copies;
    this.#calendar = calendar;
    this.#heldLines = heldLines;
  }

  /** Takes everything that changed in the calendar since the read that gave `syncToken`, or for null,
   *  everything in it, where what's missing was deleted. */
  async read(syncToken: string | null): Promise<"read" | "failed" | "gone"> {
    const events: GoogleEvent[] = [];
    let from: { syncToken?: string; pageToken?: string } = syncToken === null ? {} : { syncToken };
    let nextSyncToken: string | null = null;
    for (let more = true; more; ) {
      const page = await this.#calendar.ask((access, id) => listEvents(access, id, from));
      if ("tokenDropped" in page) return this.read(null);
      if ("gone" in page) return "gone";
      if (!("ok" in page)) {
        console.error(`Reading a Foyer calendar failed: ${problemIn(page)}`);
        return "failed";
      }
      events.push(...page.ok.events);
      nextSyncToken = page.ok.nextSyncToken ?? null;
      const { nextPageToken } = page.ok;
      more = nextPageToken !== undefined;
      from = { ...from, ...(nextPageToken === undefined ? {} : { pageToken: nextPageToken }) };
    }
    const nexts = await this.#nextsFor(events);
    if (!nexts) return "failed";
    const missing = syncToken === null ? this.#missingFrom(events) : [];
    const deletes = missing.length > 0 || events.some((event) => this.#isDeletion(event));
    if (deletes && !(await this.#calendar.isStillThere())) return "failed";

    this.#storage.transactionSync(() => {
      const { memberId } = this.#calendar;
      this.#takeAll(events, nexts);
      for (const copy of missing) {
        this.#safely({ id: copy.eventId }, () => this.#takeDeletion(copy));
      }
      this.#sql.exec(
        "UPDATE google_connections SET sync_token = ?, read_at = ? WHERE member_id = ?",
        nextSyncToken,
        Date.now(),
        memberId,
      );
    });
    return "read";
  }

  /** Takes one event as the calendar has it now, and says whether it could, which it can't while
   *  someone writes its title in Foyer, or while Google can't be reached. */
  async take(event: GoogleEvent): Promise<boolean> {
    if (this.#isDeletion(event) && !(await this.#calendar.isStillThere())) return false;
    const nexts = await this.#nextsFor([event]);
    if (!nexts) return false;
    return this.#storage.transactionSync(() => this.#takeAll([event], nexts));
  }

  /** Has the items of series whose dates Foyer can't count show their next one, once the one they
   *  show is over, and says whether it could. */
  async moveOn(): Promise<boolean> {
    for (const copy of this.#copies.overBy(this.#calendar.memberId, Date.now())) {
      const next = copy.event && (await this.#nextOf(copy.eventId, copy.event));
      if (!next) return false;
      this.#storage.transactionSync(() => this.#takeNext(copy.eventId, next));
    }
    return true;
  }

  #takeAll(events: readonly GoogleEvent[], nexts: Map<string, Next>): boolean {
    const inOrder = [
      ...events.filter(({ recurringEventId }) => recurringEventId === undefined),
      ...events.filter(({ recurringEventId }) => recurringEventId !== undefined),
    ];
    let all = true;
    for (const event of inOrder) {
      if (this.#copies.hasLeft(this.#calendar.memberId, event.id)) continue;
      this.#keepHabitWhole(event);
      all = this.#safely(event, () => this.#takeOne(event, nexts)) && all;
    }
    const own = new Set(events.map(({ id }) => id));
    for (const [seriesId, next] of nexts) if (!own.has(seriesId)) this.#takeNext(seriesId, next);
    return all;
  }

  #safely(event: GoogleEvent, taking: () => void): boolean {
    try {
      this.#storage.transactionSync(taking);
      return true;
    } catch (error) {
      const { memberId } = this.#calendar;
      const copy = this.#copies.at(memberId, event.id);
      if (error instanceof HeldElsewhere) {
        if (copy) this.#copies.keep(memberId, { ...copy, etag: "" });
        if (copy) this.#copies.queueUnlessWaiting(memberId, copy.itemId);
        return false;
      }
      if (!(error instanceof Refusal)) throw error;
      console.error(`The household refused a change from Google: ${error.message}`);
      const read = valuesIn(event, this.#calendar.timeZone);
      if (copy) this.#keep(copy, event, read ? { ...copy.event, ...read } : copy.event);
      if (copy) this.#copies.queue(memberId, copy.itemId);
      return true;
    }
  }

  #takeOne(event: GoogleEvent, nexts: Map<string, Next>): void {
    const { memberId, timeZone } = this.#calendar;
    const copy = this.#copies.at(memberId, event.id);
    if (isDateItsSeriesLeft(event)) {
      if (copy) this.#copies.findAgain(memberId, copy);
    } else if (event.recurringEventId !== undefined && copy?.occurrence !== "") {
      this.#takeDate(event, event.recurringEventId);
    } else if (copy && copy.etag === "" && isDateId(event.id)) {
      this.#foundAgain(copy, event);
    } else if (event.status === "cancelled") {
      if (copy) this.#takeDeletion(copy);
    } else {
      const next = nexts.get(event.id);
      const read = valuesIn(event, timeZone);
      const values = read && next ? { ...read, next } : read;
      if (values && copy) this.#takeChange(copy, event, values);
      else if (values && !this.#copies.hasLeft(memberId, firstSeriesIdOf(event.id))) {
        this.#add(event, values);
      }
    }
  }

  #keepHabitWhole(event: GoogleEvent): void {
    const { memberId } = this.#calendar;
    if (event.status === "cancelled" || this.#copies.at(memberId, event.id)) return;
    const before = this.#copies.before(memberId, event.id);
    const item = before && storedItem(this.#sql, before.itemId);
    if (item && isHabit(item)) this.#copies.goOnWith(memberId, event.id, before);
  }

  #add(event: GoogleEvent, values: EventValues): void {
    const { memberId, timeZone } = this.#calendar;
    const before = this.#copies.before(memberId, event.id);
    const continued = before && storedItem(this.#sql, before.itemId);
    const beside = canBeIn(continued, this.#calendar) && !continued.archived ? continued : null;
    const inbox = first<{ id: string }>(
      this.#sql,
      "SELECT item_id AS id FROM spaces WHERE kind = ? AND owner_id = ?",
      SpaceKind.INBOX,
      memberId,
    );
    const parentId = beside?.parent_id ?? inbox?.id ?? "";
    const isRow = beside?.position !== "";
    const itemId = newId();
    const act = this.#act();
    const { title, description } = values;
    const repeat = values.next ? "" : values.repeat;
    createItem(
      act,
      create(ItemCreateSchema, {
        itemId,
        parentId,
        position: isRow ? positionIn(this.#sql, parentId, "") : "",
        title,
        when: values.next?.when ?? values.when,
        repeat,
        repeatFrom: repeat === "" ? RepeatFrom.UNSPECIFIED : RepeatFrom.SCHEDULE,
        ...(beside ? { task: beside.task !== 0, icon: beside.icon } : {}),
      }),
    );
    this.#describe(act, itemId, description);
    const copy = { itemId, occurrence: "", eventId: event.id, etag: "", event: values };
    this.#keep(copy, event, values);
    const item = storedItem(this.#sql, itemId);
    if (item && !sameEvent(eventFor(item, timeZone, values), values)) {
      this.#copies.queue(memberId, itemId);
    }
  }

  #takeChange(copy: Copy, event: GoogleEvent, read: EventValues): void {
    const { memberId, timeZone } = this.#calendar;
    if (copy.etag !== "" && copy.etag === event.etag && !read.next) return;
    const known = copy.event;
    const values =
      isUncounted(read) && !read.next && known?.next ? { ...read, next: known.next } : read;
    const item = storedItem(this.#sql, copy.itemId);
    if (!canBeIn(item, this.#calendar) || item.archived !== 0 || !whenOf(item)) {
      this.#keep(copy, event, values);
      return;
    }
    const mine = eventFor(item, timeZone, known);
    for (const part of eventParts) {
      if ((known && samePart(part, known, values)) || samePart(part, mine, values)) continue;
      const bothChanged = !known || !samePart(part, known, mine);
      this.#set(part, item, values, known, bothChanged ? updatedAt(event) : null);
    }
    this.#keep(copy, event, values);
    if (known && known.repeat !== "" && !samePart("time", known, values)) {
      this.#copies.findDatesAgain(memberId, { ...copy, eventId: event.id });
    }
    const now = storedItem(this.#sql, item.id);
    if (now && !sameEvent(eventFor(now, timeZone, values), values)) {
      this.#copies.queue(memberId, item.id);
    }
  }

  #set(
    part: EventPart,
    item: StoredItem,
    values: EventValues,
    known: EventValues | null,
    at: number | null,
  ): void {
    const itemId = item.id;
    const after = (...of: string[]) =>
      this.#act(at, ...of.map((value) => setAtOf(item)[value]?.[0]));
    if (part === "title") {
      const { title } = values;
      setTitle(after("title"), create(ItemSetTitleSchema, { itemId, title }));
    } else if (part === "description") {
      setGoogleDescription(after("googleDescription"), item, values.description);
    } else {
      const { when, repeat } = timesFrom(values, item, known, this.#calendar.timeZone);
      const act = after("when", "repeat");
      const ruleBefore = known?.repeat ?? item.repeat;
      const ruleChanged = values.repeat !== ruleBefore && repeat !== item.repeat;
      if (ruleChanged && repeat === "") {
        setRepeat(act, create(ItemSetRepeatSchema, { itemId }));
      }
      setWhen(act, create(ItemSetWhenSchema, { itemId, when }));
      if (repeat !== "" && repeat !== item.repeat) {
        const repeatFrom = RepeatFrom.SCHEDULE;
        setRepeat(act, create(ItemSetRepeatSchema, { itemId, repeat, repeatFrom }));
      }
    }
  }

  #takeDeletion(copy: Copy): void {
    const { memberId } = this.#calendar;
    const { itemId } = copy;
    const item = storedItem(this.#sql, itemId);
    const own = this.#copies.ownDatesOf(memberId, copy.eventId);
    this.#copies.forget(memberId, itemId);
    if (canBeIn(item, this.#calendar) && item.archived === 0) {
      if (item.task === 0 && !isHabit(item)) {
        remove(this.#act(), create(DeleteSchema, { id: itemId }));
      } else {
        const act = this.#act(null, setAtOf(item).when?.[0], setAtOf(item).repeat?.[0]);
        if (item.repeat !== "") setRepeat(act, create(ItemSetRepeatSchema, { itemId }));
        setWhen(act, create(ItemSetWhenSchema, { itemId }));
      }
    }
    for (const each of own) this.#takeDeletion(each);
  }

  #takeDate(event: GoogleEvent, seriesId: string): void {
    const { memberId, timeZone } = this.#calendar;
    const series = this.#copies.at(memberId, seriesId);
    if (!series?.event || series.occurrence !== "" || isUncounted(series.event)) return;
    const occurrence =
      this.#copies.at(memberId, event.id)?.occurrence ?? dayOfInstance(event, series.event);
    const item = storedItem(this.#sql, series.itemId);
    if (!occurrence || !item) return;
    const own = ownItemOn(this.#sql, item.id, occurrence);
    const ownCopy = own && this.#copies.of(memberId, own.id);
    if (own && (!ownCopy || isDateId(ownCopy.eventId))) {
      if (ownCopy) this.#foundAgain(ownCopy, event);
      else this.#copies.queue(memberId, own.id);
      return;
    }
    const read = dateIn(event, series.event, occurrence);
    if (!read) return;
    const regular = dateOf(series.event, occurrence);
    const known = this.#copies.of(memberId, item.id, occurrence);
    const copy = { itemId: item.id, occurrence, eventId: event.id, etag: "", event: read };
    this.#keep(copy, event, read);
    if (own || known?.etag === "") {
      this.#copies.queue(memberId, item.id);
      return;
    }
    const before = known?.event ?? regular;
    if (sameEvent(before, read)) return;
    if (!canBeIn(item, this.#calendar) || item.archived !== 0) return;
    if (!repeatsOn(seriesOf(item), occurrence)) return;

    const changed = changedDate(this.#sql, item.id, occurrence);
    const mine = dateWanted(
      this.#sql,
      item,
      series.event,
      occurrence,
      this.#calendar,
      this.#copies,
    );
    if (mine && sameEvent(mine, read)) return;
    const bothChanged = mine !== null && !sameEvent(before, mine);
    const act = this.#act(bothChanged ? updatedAt(event) : null, changed?.at);
    const when = timesFrom(read, item, null, timeZone).when;
    const ownWords = (["title", "description"] as const).some(
      (part) => !samePart(part, before, read) && !samePart(part, regular, read),
    );
    if (ownWords && !read.cancelled && !isHabit(item)) {
      const itemId = newId();
      const { title, description } = read;
      const { parent_id, icon } = item;
      const [parentId, seriesItemId, task] = [parent_id ?? "", item.id, item.task !== 0];
      const values = { itemId, parentId, title, task, when, icon, occurrence };
      createItem(act, create(ItemCreateSchema, { ...values, seriesId: seriesItemId }));
      this.#describe(act, itemId, description);
      this.#keep({ ...copy, itemId, occurrence: "" }, event, read);
      return;
    }
    const isMoved = !read.cancelled && !samePart("time", regular, read);
    const change = {
      itemId: item.id,
      occurrence,
      skipped: read.cancelled === true,
      ...(isMoved ? { when } : {}),
    };
    setOccurrence(act, create(OccurrenceSetSchema, change));
    this.#copies.queue(memberId, item.id);
  }

  #foundAgain(copy: Copy, event: GoogleEvent): void {
    const { memberId, timeZone } = this.#calendar;
    const cancelled = event.status === "cancelled" ? { cancelled: true as const } : {};
    const read = valuesIn(event, timeZone) ?? copy.event;
    this.#keep(copy, event, read && { ...read, ...cancelled });
    this.#copies.queue(memberId, copy.itemId);
  }

  #takeNext(seriesId: string, next: Next): void {
    const { memberId, timeZone } = this.#calendar;
    const copy = this.#copies.at(memberId, seriesId);
    if (!copy?.event) return;
    const values = { ...copy.event, next };
    this.#safely({ id: seriesId, etag: copy.etag ?? "" }, () => {
      const item = storedItem(this.#sql, copy.itemId);
      const current = canBeIn(item, this.#calendar) && item.archived === 0 ? item : null;
      if (current && !samePart("time", eventFor(current, timeZone, copy.event), values)) {
        this.#set("time", current, values, copy.event, null);
      }
      this.#copies.keep(memberId, { ...copy, event: values });
    });
  }

  #describe(act: Act, itemId: string, description: string): void {
    const item = description !== "" && storedItem(this.#sql, itemId);
    if (item) setGoogleDescription(act, item, description);
  }

  #missingFrom(events: readonly GoogleEvent[]): Copy[] {
    const listed = new Set(events.map(({ id }) => id));
    return this.#copies.allOf(this.#calendar.memberId).filter(({ occurrence, eventId, etag }) => {
      const isSeriesOrSingle = occurrence === "" && !isDateId(eventId);
      return isSeriesOrSingle && etag !== null && !listed.has(eventId);
    });
  }

  #isDeletion(event: GoogleEvent): boolean {
    if (event.status !== "cancelled" || isDateItsSeriesLeft(event)) return false;
    return this.#copies.at(this.#calendar.memberId, event.id) !== null;
  }

  #keep(copy: Copy, sent: GoogleEvent, event: EventValues | null): void {
    const { memberId } = this.#calendar;
    this.#copies.keep(memberId, { ...copy, eventId: sent.id, etag: sent.etag ?? "", event });
  }

  #act(at: number | null = null, ...after: (number | undefined)[]): Act {
    const now = Date.now();
    const last = Math.max(0, ...after.map((each) => each ?? 0));
    return {
      sql: this.#sql,
      memberId: this.#calendar.memberId,
      at: at === null ? Math.max(now, last + 1) : Math.min(at, now),
      changeId: newId(),
      now,
      seq: nextSeq(this.#sql),
      heldElsewhere: this.#heldLines(),
    };
  }

  async #nextsFor(events: readonly GoogleEvent[]): Promise<Map<string, Next> | null> {
    const { memberId, timeZone } = this.#calendar;
    const series = new Map<string, EventValues>();
    for (const event of events) {
      const known = this.#copies.at(memberId, event.recurringEventId ?? event.id)?.event;
      const values = event.recurringEventId ? known : valuesIn(event, timeZone);
      if (event.status === "cancelled" && !event.recurringEventId) continue;
      if (values && isUncounted(values)) series.set(event.recurringEventId ?? event.id, values);
    }
    const nexts = new Map<string, Next>();
    for (const [seriesId, values] of series) {
      const next = await this.#nextOf(seriesId, values);
      if (!next) return null;
      nexts.set(seriesId, next);
    }
    return nexts;
  }

  async #nextOf(seriesId: string, values: EventValues): Promise<Next | null> {
    const now = Date.now();
    const within = { timeMin: now, timeMax: now + furthestNextDate };
    const answer = await this.#calendar.ask((access, id) =>
      listInstances(access, id, seriesId, within),
    );
    if ("failed" in answer) return null;
    const dates = "ok" in answer ? answer.ok.events : [];
    const [soonest] = dates
      .flatMap((event) => {
        const when = whenIn(event, this.#calendar.timeZone);
        return when ? [{ eventId: event.id, when, last: false }] : [];
      })
      .sort((a, b) => (a.when.starts < b.when.starts ? -1 : 1));
    const known = values.next ?? { eventId: "", when: values.when };
    return soonest ?? { ...known, last: true };
  }
}

function isDateItsSeriesLeft({ id, status, recurringEventId }: GoogleEvent): boolean {
  return status === "cancelled" && recurringEventId === undefined && isDateId(id);
}

function updatedAt(event: GoogleEvent): number {
  return Date.parse(event.updated ?? "") || Date.now();
}
