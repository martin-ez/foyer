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

/** A wash painted on a calendar page for the events of the member's other calendars, in the page's
 *  points, with the lines printed on it, which may be none. */
export type PaintedBlock = { key: string; box: Box; lines: string[] };

/** How a painted block is laid out on a page, in its points: how far in from a day's column its
 *  wash stops, how far in its words are from its sides, half that above and below them, how tall
 *  a line of them is, and how far into a month's square it starts, right of the date, on a month
 *  printed at its size and on one too small to print on. */
export type PaintMeasures = {
  inset: number;
  padding: number;
  line: number;
  fromDate: number;
  fromSmallDate: number;
};

type OnDay = {
  event: OtherEvent;
  allDay: boolean;
  from: number;
  to: number;
  startsThatDay: boolean;
};

/** The washes a calendar page paints for the events of the member's other calendars, under
 *  everything on it, in the device's time zone. On a day's or a week's page, an event with times
 *  runs down its day's column from its start to its end on the timeline, with its time and title
 *  at its top, and the day's all-day events share a strip between the head and the timeline. On a
 *  month's page, a day's events are printed right of its date, two lines at most, or, `small`, a
 *  wash alone says it has some. */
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
  { inset, padding, line }: PaintMeasures,
): PaintedBlock[] {
  const timeline = layout.timeline ?? dayTimeline(a4Portrait);
  const x = column.x + inset;
  const width = dayColumn.width - 2 * inset;
  const blocks: PaintedBlock[] = [];
  const allDay = events.filter((each) => each.allDay);
  if (allDay.length > 0) {
    const top = dayColumn.head;
    blocks.push({
      key: `${date} all day`,
      box: { x, y: top, width, height: timeline.top - top },
      lines: [allDay.map(({ event }) => event.title).join(" · ")],
    });
  }
  let printedTo = Number.NEGATIVE_INFINITY;
  for (const each of events.filter(({ allDay }) => !allDay)) {
    const top = heightOfTime(timeline, each.from);
    const bottom = Math.max(heightOfTime(timeline, each.to), top + line + padding);
    const roomy = top >= printedTo;
    if (roomy) printedTo = top + line + padding;
    const time = each.startsThatDay ? `${describeTime(each.from)} ` : "";
    blocks.push({
      key: `${date} ${each.event.id}`,
      box: { x, y: top, width, height: bottom - top },
      lines: roomy ? [`${time}${each.event.title}`] : [],
    });
  }
  return blocks;
}

function paintedInSquare(
  date: string,
  square: Box,
  events: OnDay[],
  { padding, line, fromDate, fromSmallDate }: PaintMeasures,
  small: boolean,
): PaintedBlock[] {
  const row = monthSquare.date;
  const from = small ? fromSmallDate : fromDate;
  const x = square.x + from;
  const width = square.width - from - row.x;
  const lines = small ? [] : linesInSquare(events, Math.floor(row.height / line));
  const height = small ? row.height : Math.min(lines.length * line + padding, row.height);
  return [{ key: `${date} painted`, box: { x, y: square.y + row.y, width, height }, lines }];
}

function linesInSquare(events: OnDay[], room: number): string[] {
  const lines = events.map(({ event, allDay, from, startsThatDay }) =>
    allDay || !startsThatDay ? event.title : `${describeTime(from)} ${event.title}`,
  );
  if (lines.length <= room) return lines;
  const shown = lines.slice(0, Math.max(room - 1, 0));
  return [...shown, `+${lines.length - shown.length} more`];
}

function otherEventsOnDay(events: readonly OtherEvent[], date: string): OnDay[] {
  const dayStart = momentInLocalDay(date, 0);
  const dayEnd = momentInLocalDay(addDays(date, 1), 0);
  const minutesFrom = (at: number) => (at >= dayEnd ? 1440 : minutesIntoLocalDay(at, date));
  const found = events.flatMap((event): OnDay[] => {
    if (event.startsOn !== "") {
      const on = event.startsOn <= date && date <= event.endsOn;
      return on
        ? [{ event, allDay: true, from: 0, to: 0, startsThatDay: event.startsOn === date }]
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
