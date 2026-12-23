import { newId } from "@foyer/shared/documents";
import {
  deleteEvent,
  findCalendar,
  findInstance,
  type GoogleEvent,
  insertEvent,
  patchEvent,
  readEvent,
} from "../../google-calendar";
import { historyOf } from "../occurrences";
import { type StoredItem, storedItem } from "../things";
import { type FoyerCalendar, problemIn, Stop } from "./calendar";
import type { Copies, Copy, Write } from "./copies";
import {
  dateIn,
  dateOf,
  type EventValues,
  fieldsToChange,
  fieldsToMake,
  isDateId,
  isOn,
  originalStart,
  sameEvent,
  samePart,
  valuesIn,
} from "./event";
import type { Reader } from "./reading";
import { dateWanted, eventWanted } from "./wanted";

/** After how many failures in a row nothing more is written in a run. */
const mostFailures = 3;

/** Writes what changed in the household to a member's Foyer calendar. */
export class Writer {
  readonly #sql: SqlStorage;
  readonly #copies: Copies;
  readonly #calendar: FoyerCalendar;
  readonly #reader: Reader;

  constructor(sql: SqlStorage, copies: Copies, calendar: FoyerCalendar, reader: Reader) {
    this.#sql = sql;
    this.#copies = copies;
    this.#calendar = calendar;
    this.#reader = reader;
  }

  /** Writes everything whose time to be written has come. What fails is tried again later, and once
   *  a few in a row have, so is the rest. */
  async writeAll(): Promise<void> {
    const { memberId } = this.#calendar;
    let failures = 0;
    for (;;) {
      const due = this.#copies.due(memberId, Date.now());
      if (due.length === 0) return;
      for (const write of due) {
        if (await this.#write(write.item_id)) {
          this.#copies.written(write);
          failures = 0;
          continue;
        }
        this.#copies.failed(write, Date.now());
        failures += 1;
        if (failures < mostFailures) continue;
        this.#copies.postpone(memberId, this.#nextTryOf(write));
        return;
      }
    }
  }

  #nextTryOf({ item_id }: Write): number {
    const { memberId } = this.#calendar;
    return this.#copies.nextTryOf(memberId, item_id) ?? Date.now();
  }

  async #write(itemId: string): Promise<boolean> {
    const { memberId } = this.#calendar;
    const item = storedItem(this.#sql, itemId);
    const copy = this.#copies.of(memberId, itemId);
    const wanted = eventWanted(this.#sql, item, this.#calendar, copy);
    if (!item || !wanted) return copy ? this.#delete(copy) : true;
    if (copy?.event && copy.etag) return this.#change(item, copy, wanted);
    if (copy?.etag === "" && !isDateId(copy.eventId)) return this.#readAgain(copy);
    return this.#place(item, copy, wanted);
  }

  async #place(item: StoredItem, copy: Copy | null, wanted: EventValues): Promise<boolean> {
    const { memberId } = this.#calendar;
    const series = await this.#seriesOf(item);
    if (series === "failed") return false;
    if (series?.event && series.etag && series.event.repeat !== "") {
      const found = await this.#find(series, series.event, item.occurrence);
      if (found === "failed") return false;
      if (found) {
        const own = { ...found, itemId: item.id, occurrence: "" };
        this.#copies.keep(memberId, own);
        if (copy && copy.eventId !== own.eventId && !(await this.#drop(copy.eventId))) return false;
        return this.#change(item, own, wanted);
      }
    }
    const isStale = copy !== null && isDateId(copy.eventId);
    if (isStale && !(await this.#drop(copy.eventId))) return false;
    return this.#make(item, isStale ? null : copy, wanted);
  }

  async #seriesOf({ series_id }: StoredItem): Promise<Copy | null | "failed"> {
    if (series_id === "") return null;
    const { memberId } = this.#calendar;
    const copy = this.#copies.of(memberId, series_id);
    const series = storedItem(this.#sql, series_id);
    if (copy?.etag || !eventWanted(this.#sql, series, this.#calendar, copy)) return copy;
    if (!(await this.#write(series_id))) return "failed";
    const written = this.#copies.of(memberId, series_id);
    return written?.etag === "" ? "failed" : written;
  }

  async #make(item: StoredItem, copy: Copy | null, wanted: EventValues): Promise<boolean> {
    const { memberId, timeZone } = this.#calendar;
    const eventId = copy?.eventId ?? newId().replaceAll("-", "");
    const made: Copy = { itemId: item.id, occurrence: "", eventId, etag: null, event: null };
    this.#copies.keep(memberId, made);
    const answer = await this.#calendar.ask((access, id) =>
      insertEvent(access, id, eventId, fieldsToMake(wanted)),
    );
    if ("ok" in answer) {
      const event = valuesIn(answer.ok, timeZone) ?? wanted;
      const kept = { ...made, etag: answer.ok.etag ?? "", event };
      this.#copies.keep(memberId, kept);
      return event.repeat === "" || this.#changeDates(item, kept, event);
    }
    if ("gone" in answer) throw new Stop("calendar-gone");
    if ("conflict" in answer) return this.#takeOver(item, made, wanted);
    return this.#refused("Adding an event to", answer);
  }

  async #takeOver(item: StoredItem, copy: Copy, wanted: EventValues): Promise<boolean> {
    const found = await this.#calendar.ask((access, id) => readEvent(access, id, copy.eventId));
    if (!("ok" in found)) return this.#refused("Reading an event of", found);
    if (found.ok.status !== "cancelled") return this.#take(copy, found.ok);
    this.#copies.forget(this.#calendar.memberId, copy.itemId);
    return this.#make(item, null, wanted);
  }

  async #change(item: StoredItem, copy: Copy, wanted: EventValues): Promise<boolean> {
    const { memberId, timeZone } = this.#calendar;
    const known = copy.event ?? wanted;
    const changes = fieldsToChange(known, wanted);
    let now: Copy & { event: EventValues } = { ...copy, event: known };
    if (changes) {
      const answer = await this.#calendar.ask((access, id) =>
        patchEvent(access, id, copy.eventId, copy.etag ?? "", changes),
      );
      if ("changedSince" in answer || "gone" in answer) return this.#readAgain(copy);
      if (!("ok" in answer)) return this.#refused("Changing an event of", answer);
      const read = valuesIn(answer.ok, timeZone) ?? wanted;
      const event = known.next && wanted.next ? { ...read, next: known.next } : read;
      now = { ...copy, etag: answer.ok.etag ?? "", event };
      this.#copies.keep(memberId, now);
      if (known.repeat !== "") {
        this.#copies.findDatesAgain(memberId, now, { cancelled: !samePart("time", known, wanted) });
      }
    }
    if (known.next && wanted.next && !samePart("time", known, wanted)) {
      return this.#moveNext(now, wanted.next.when);
    }
    if (wanted.repeat !== "" && !wanted.next) return this.#changeDates(item, now, now.event);
    return known.repeat === "" || wanted.next !== undefined || this.#dropDates(item);
  }

  async #moveNext(copy: Copy, when: EventValues["when"]): Promise<boolean> {
    const next = copy.event?.next;
    if (!copy.event || !next || next.eventId === "") return true;
    const found = await this.#calendar.ask((access, id) => readEvent(access, id, next.eventId));
    if ("gone" in found) return true;
    if (!("ok" in found)) return this.#refused("Reading an event of", found);
    const before = { title: "", description: "", when: next.when, repeat: "" };
    const changes = fieldsToChange(before, { ...before, when });
    const { etag = "" } = found.ok;
    if (changes) {
      const answer = await this.#calendar.ask((access, id) =>
        patchEvent(access, id, next.eventId, etag, changes),
      );
      if (!("ok" in answer)) return this.#refused("Changing an event of", answer);
    }
    const event = { ...copy.event, next: { ...next, when } };
    this.#copies.keep(this.#calendar.memberId, { ...copy, event });
    return true;
  }

  async #changeDates(item: StoredItem, copy: Copy, series: EventValues): Promise<boolean> {
    const { memberId } = this.#calendar;
    const days = new Set([
      ...[...historyOf(this.#sql, item.id).changed].map(({ occurrence }) => occurrence),
      ...this.#copies.datesOf(memberId, item.id).map(({ occurrence }) => occurrence),
    ]);
    for (const day of [...days].sort()) {
      if (!(await this.#changeDate(item, copy, series, day))) return false;
    }
    return true;
  }

  async #changeDate(
    item: StoredItem,
    copy: Copy,
    series: EventValues,
    day: string,
  ): Promise<boolean> {
    const { memberId } = this.#calendar;
    const wanted = dateWanted(this.#sql, item, series, day, this.#calendar, this.#copies);
    let date = this.#copies.of(memberId, item.id, day);
    if (!wanted) {
      if (date) this.#copies.forgetDate(memberId, date);
      return true;
    }
    if (!date && (sameEvent(wanted, dateOf(series, day)) || !isOn(series, day))) return true;
    const bringsBack = date?.event?.cancelled && !wanted.cancelled;
    if (!date?.event || date.etag === "" || bringsBack) {
      const found = await this.#find(copy, series, day);
      if (found === "failed") return false;
      if (date && date.eventId !== found?.eventId && !(await this.#drop(date.eventId)))
        return false;
      if (!found) {
        if (date) this.#copies.forgetDate(memberId, date);
        return true;
      }
      date = found;
      this.#copies.keep(memberId, date);
    }
    return this.#matchDate(date, wanted);
  }

  async #matchDate(date: Copy, wanted: EventValues): Promise<boolean> {
    const { memberId } = this.#calendar;
    const { event: known, eventId, etag } = date;
    if (!known || sameEvent(known, wanted)) return true;
    if (wanted.cancelled) {
      if (!(await this.#drop(eventId))) return false;
      this.#copies.keep(memberId, { ...date, event: wanted });
      return true;
    }
    const changes = fieldsToChange(known, wanted);
    if (!changes) return true;
    const answer = await this.#calendar.ask((access, id) =>
      patchEvent(access, id, eventId, etag ?? "", changes),
    );
    if ("changedSince" in answer || "gone" in answer) return this.#readAgain(date);
    if (!("ok" in answer)) return this.#refused("Changing one date in", answer);
    const event = valuesIn(answer.ok, this.#calendar.timeZone) ?? wanted;
    this.#copies.keep(memberId, { ...date, etag: answer.ok.etag ?? "", event });
    return true;
  }

  async #dropDates(item: StoredItem): Promise<boolean> {
    const { memberId } = this.#calendar;
    for (const date of this.#copies.datesOf(memberId, item.id)) {
      if (!(await this.#drop(date.eventId))) return false;
      this.#copies.forgetDate(memberId, date);
    }
    return true;
  }

  async #find(series: Copy, values: EventValues, day: string): Promise<Copy | null | "failed"> {
    const { itemId, eventId } = series;
    const answer = await this.#calendar.ask((access, id) =>
      findInstance(access, id, eventId, originalStart(values, day)),
    );
    if ("gone" in answer) return null;
    if (!("ok" in answer)) {
      return this.#refused("Finding one date in", answer) ? null : "failed";
    }
    const event = answer.ok && dateIn(answer.ok, values, day);
    if (!event) return null;
    const { id, etag = "" } = answer.ok ?? { id: "" };
    return { itemId, occurrence: day, eventId: id, etag, event };
  }

  async #delete(copy: Copy): Promise<boolean> {
    const { memberId } = this.#calendar;
    if (!(await this.#drop(copy.eventId))) return false;
    this.#copies.findDatesAgain(memberId, copy);
    this.#copies.forget(memberId, copy.itemId);
    return true;
  }

  async #drop(eventId: string): Promise<boolean> {
    const answer = await this.#calendar.ask((access, id) => deleteEvent(access, id, eventId));
    return "ok" in answer || "gone" in answer || this.#refused("Deleting an event of", answer);
  }

  async #readAgain(copy: Copy): Promise<boolean> {
    const answer = await this.#calendar.ask((access, id) => readEvent(access, id, copy.eventId));
    if ("ok" in answer) return this.#take(copy, answer.ok);
    if (!("gone" in answer)) return this.#refused("Reading an event of", answer);
    const calendar = await this.#calendar.ask(findCalendar);
    if ("gone" in calendar) throw new Stop("calendar-gone");
    if (!("ok" in calendar)) return this.#refused("Finding", calendar);
    if (isDateId(copy.eventId)) {
      this.#copies.keep(this.#calendar.memberId, { ...copy, etag: "" });
      this.#copies.queue(this.#calendar.memberId, copy.itemId);
      return true;
    }
    return this.#take(copy, { id: copy.eventId, status: "cancelled" });
  }

  async #take(copy: Copy, event: GoogleEvent): Promise<boolean> {
    const taken = await this.#reader.take(event);
    if (taken) this.#copies.queue(this.#calendar.memberId, copy.itemId);
    return taken;
  }

  #refused(what: string, answer: object): boolean {
    console.error(`${what} a Foyer calendar failed: ${problemIn(answer)}`);
    return "invalid" in answer;
  }
}
