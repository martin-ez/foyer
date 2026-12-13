import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  addDays,
  type Box,
  type CalendarLayout,
  dayColumn,
  dayTimeline,
  heightOfTime,
} from "@foyer/shared";
import type { OtherEvent } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { describeTime, minutesIntoLocalDay, momentInLocalDay } from "../page/calendar-date";

/** A block shaded on a day's column for an event of the member's other calendars, in the page's
 *  points, keyed to stay the same while it does, with the words printed on it `above` its top. */
export type PaintedBlock = { key: string; box: Box; words: PaintedWords; above: number };

/** What a painted block prints: nothing, or an event's title with its time under it where there's
 *  room, set `small` where only a small line fits, as in the strip under a day's head. */
export type PaintedWords = null | { title: string; time: string | null; small: boolean };

/** How a painted block is laid out on a page, in its points. */
export type PaintMeasures = {
  /** How far in from a day's column its block stops. */
  inset: number;
  /** How far in its words are from its sides, and at most half that from its top. */
  padding: number;
  /** How tall a line of an event's title is. */
  title: number;
  /** How tall a line of an event's time is, and a small line. */
  time: number;
};

type OnDay = {
  event: OtherEvent;
  allDay: boolean;
  from: number;
  to: number;
  time: string;
};

/** The blocks a day's or a week's page shades for the member's other calendars' events, by the
 *  device's clock: down a day's column from start to end, and all-day ones under its head. */
export function paintedBlocks(
  layout: CalendarLayout,
  events: Iterable<OtherEvent>,
  measures: PaintMeasures,
): PaintedBlock[] {
  const all = [...events];
  if (all.length === 0 || (layout.head === null && layout.band === null)) return [];
  return layout.days.flatMap(({ date, box }) => {
    const today = otherEventsOnDay(all, date);
    return today.length === 0 ? [] : paintedInColumn(layout, date, box, today, measures);
  });
}

/** How many of the member's other calendars' events reach into each of `dates`, by the device's
 *  clock, leaving out the days they don't. */
export function otherEventsByDay(
  events: Iterable<OtherEvent>,
  dates: Iterable<string>,
): Map<string, number> {
  const all = [...events];
  const counts = new Map<string, number>();
  if (all.length === 0) return counts;
  for (const date of dates) {
    const count = otherEventsOnDay(all, date).length;
    if (count > 0) counts.set(date, count);
  }
  return counts;
}

function paintedInColumn(
  layout: CalendarLayout,
  date: string,
  column: Box,
  events: OnDay[],
  { inset, padding, title, time }: PaintMeasures,
): PaintedBlock[] {
  const timeline = layout.timeline ?? dayTimeline(a4Portrait);
  const x = column.x + inset;
  const width = dayColumn.width - 2 * inset;
  const blocks: PaintedBlock[] = [];
  const allDay = events.filter((each) => each.allDay);
  if (allDay.length > 0) {
    const top = dayColumn.head;
    const height = timeline.top - top;
    blocks.push({
      key: `${date} all day`,
      box: { x, y: top, width, height },
      words: { title: allDay.map(({ event }) => event.title).join(" · "), time: null, small: true },
      above: Math.max(0, Math.min(padding / 2, (height - time) / 2)),
    });
  }
  let printedTo = Number.NEGATIVE_INFINITY;
  for (const each of events.filter(({ allDay }) => !allDay)) {
    const top = heightOfTime(timeline, each.from);
    const bottom = Math.max(heightOfTime(timeline, each.to), top + title + padding);
    const roomy = top >= printedTo;
    const timed = bottom - top >= title + time + padding;
    if (roomy) printedTo = top + title + (timed ? time : 0) + padding;
    blocks.push({
      key: `${date} ${each.event.id}`,
      box: { x, y: top, width, height: bottom - top },
      words: roomy
        ? { title: each.event.title, time: timed ? each.time : null, small: false }
        : null,
      above: padding / 2,
    });
  }
  return blocks;
}

function otherEventsOnDay(events: readonly OtherEvent[], date: string): OnDay[] {
  const dayStart = momentInLocalDay(date, 0);
  const dayEnd = momentInLocalDay(addDays(date, 1), 0);
  const minutesFrom = (at: number) => (at >= dayEnd ? 1440 : minutesIntoLocalDay(at, date));
  const found = events.flatMap((event): OnDay[] => {
    if (event.startsOn !== "") {
      const on = event.startsOn <= date && date <= event.endsOn;
      return on
        ? [
            {
              event,
              allDay: true,
              from: 0,
              to: 0,
              time: "",
            },
          ]
        : [];
    }
    if (!event.startsAt || !event.endsAt) return [];
    const starts = timestampMs(event.startsAt);
    const ends = Math.max(timestampMs(event.endsAt), starts);
    const reaches = starts < dayEnd && (ends > dayStart || starts >= dayStart);
    if (!reaches) return [];
    const from = Math.max(starts, dayStart);
    const to = Math.min(ends, dayEnd);
    return [
      {
        event,
        allDay: false,
        from: minutesFrom(from),
        to: minutesFrom(to),
        time: `${clockAt(starts)} – ${clockAt(ends)}`,
      },
    ];
  });
  return found.sort(
    (a, b) =>
      Number(b.allDay) - Number(a.allDay) ||
      a.from - b.from ||
      a.event.title.localeCompare(b.event.title) ||
      a.event.id.localeCompare(b.event.id),
  );
}

function clockAt(at: number): string {
  const moment = new Date(at);
  return describeTime(moment.getHours() * 60 + moment.getMinutes());
}
