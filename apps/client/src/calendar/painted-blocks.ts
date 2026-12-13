import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  addDays,
  type Box,
  type CalendarLayout,
  dayColumn,
  dayTimeline,
  heightOfTime,
  monthSquare,
} from "@foyer/shared";
import type { OtherEvent } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { describeTime, minutesIntoLocalDay, momentInLocalDay } from "../page/calendar-date";

/** A block shaded on a calendar page for the events of the member's other calendars, in the page's
 *  points, keyed to stay the same while they do, with the words printed on it `above` its top. */
export type PaintedBlock = { key: string; box: Box; words: PaintedWords; above: number };

/** What a painted block prints: nothing; an event's title, with its time under it where there's
 *  room; or lines set small, each a time, if any, before titles, and how many more events there
 *  are than lines. */
export type PaintedWords =
  | null
  | { title: string; time: string | null }
  | { lines: { time: string; title: string }[]; more: number };

/** How a painted block is laid out on a page, in its points. */
export type PaintMeasures = {
  /** How far in from a day's column its block stops. */
  inset: number;
  /** How far in its words are from its sides, and at most half that from its top. */
  padding: number;
  /** How tall a line of an event's title is. */
  title: number;
  /** How tall a line of an event's time is, and a line of a month's square. */
  time: number;
  /** How far into a month's square it starts, right of the date. */
  fromDate: number;
  /** How far into a month's square it starts where the month is too small to print on. */
  fromSmallDate: number;
};

type OnDay = {
  event: OtherEvent;
  allDay: boolean;
  from: number;
  to: number;
  startsThatDay: boolean;
  time: string;
};

/** The blocks a calendar page shades for the member's other calendars' events, by the device's
 *  clock: down a day's column from start to end, all-day ones under its head, or right of a
 *  month's date in two lines at most, without words when `small`. */
export function paintedBlocks(
  layout: CalendarLayout,
  events: Iterable<OtherEvent>,
  measures: PaintMeasures,
  small = false,
): PaintedBlock[] {
  const all = [...events];
  if (all.length === 0) return [];
  const onDays = layout.head !== null || layout.band !== null;
  return layout.days.flatMap(({ date, box }) => {
    const today = otherEventsOnDay(all, date);
    if (today.length === 0) return [];
    return onDays
      ? paintedInColumn(layout, date, box, today, measures)
      : paintedInSquare(date, box, today, measures, small);
  });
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
      words: {
        lines: [{ time: "", title: allDay.map(({ event }) => event.title).join(" · ") }],
        more: 0,
      },
      above: wordsAbove(height, time, padding),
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
      words: roomy ? { title: each.event.title, time: timed ? each.time : null } : null,
      above: padding / 2,
    });
  }
  return blocks;
}

function paintedInSquare(
  date: string,
  square: Box,
  events: OnDay[],
  { padding, time, fromDate, fromSmallDate }: PaintMeasures,
  small: boolean,
): PaintedBlock[] {
  const row = monthSquare.date;
  const from = small ? fromSmallDate : fromDate;
  const x = square.x + from;
  const width = square.width - from - row.x;
  const box = (height: number) => ({ x, y: square.y + row.y, width, height });
  if (small) return [{ key: `${date} painted`, box: box(row.height), words: null, above: 0 }];
  const room = Math.floor(row.height / time);
  const fits = events.length <= room ? events.length : Math.max(room - 1, 0);
  const lines = Math.min(events.length, room);
  const height = Math.min(lines * time + padding, row.height);
  return [
    {
      key: `${date} painted`,
      box: box(height),
      above: wordsAbove(height, lines * time, padding),
      words: {
        lines: events.slice(0, fits).map(({ event, allDay, from, startsThatDay }) => ({
          time: allDay || !startsThatDay ? "" : describeTime(from),
          title: event.title,
        })),
        more: events.length - fits,
      },
    },
  ];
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
              startsThatDay: event.startsOn === date,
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
        startsThatDay: starts >= dayStart,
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

function wordsAbove(height: number, words: number, padding: number): number {
  return Math.max(0, Math.min(padding / 2, (height - words) / 2));
}
