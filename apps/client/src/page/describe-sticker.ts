import { timestampMs } from "@bufbuild/protobuf/wkt";
import { minutesOf } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { timeOf } from "../calendar/events";
import { spokenNote } from "../notebook/notes";
import { describeTime } from "./calendar-date";

/** What a sticker says to VoiceOver's users: its item's name, with a task's time and next date
 *  when it repeats, or when an event with times starts and ends on the device's clock, or that it's
 *  hidden when the member can't see its item; a picture's, its caption. */
export function describeSticker(sticker: Sticker, item: Item | undefined, locale?: string): string {
  if (sticker.kind === StickerKind.EVENT) {
    if (!item) return "Event, hidden";
    if (!item.startsAt || !item.endsAt) return `Event: ${item.title}`;
    const clock = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
    const [start, end] = [item.startsAt, item.endsAt].map((at) => clock.format(timestampMs(at)));
    return `Event: ${item.title}, ${start} to ${end}`;
  }
  if (sticker.kind === StickerKind.NOTE) return item ? spokenNote(item, locale) : "Note, hidden";
  if (sticker.kind === StickerKind.IMAGE)
    return sticker.caption === "" ? "Picture" : `Picture: ${sticker.caption}`;
  if (sticker.kind !== StickerKind.TASK) return "Sticker";
  if (!item) return "Task, hidden";
  const time = item.time === "" ? "" : `, at ${describeTime(minutesOf(item.time), locale)}`;
  const repeats = item.repeat ? `, repeats, next on ${item.date}` : "";
  return `Task: ${item.title}${time}${repeats}`;
}

/** The time a sticker one line tall, as on a calendar page, shows before its item's title: a
 *  task's time, or when an event with times starts on the device's clock. Null for anything else,
 *  such as an all-day event or a task without a time. */
export function stickerClock(item: Item, locale?: string): string | null {
  if (item.kind === ItemKind.TASK) {
    return item.time === "" ? null : describeTime(minutesOf(item.time), locale);
  }
  const time = item.kind === ItemKind.EVENT ? timeOf(item) : null;
  if (!time || time.allDay) return null;
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(
    time.startsAt,
  );
}
