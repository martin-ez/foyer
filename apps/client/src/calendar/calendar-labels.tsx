import {
  type Box,
  type CalendarLayout,
  calendarStickerSize,
  dayColumn,
  monthSquare,
} from "@foyer/shared";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { stuck, text, textState, useLayout } from "../design/styles";
import { calendarPrint, colours, radii, type TextLook, textStyle } from "../design/tokens";
import { describeDay, weekdayOf } from "../page/calendar-date";
import { useStickerDrag } from "../page/sticker-drag";
import { describeCounts } from "./day-stickers";

/** What a calendar page prints in words for each day, in its points: its date, which opens the day
 *  from a week or a month, its weekday on a day or a week, how many tasks and events it has on a
 *  week or a month, and its all-day events past its last slot. `DayHead` and `MonthDay` say how.
 *  Where a month has `onPickDay`, its date picks any other day of the month than the one `picked`,
 *  which it opens. */
export function CalendarLabels({
  layout,
  today,
  countOn,
  allDayOn,
  moreOn,
  picked,
  onPickDay,
  onOpenDay,
}: {
  layout: CalendarLayout;
  today: string;
  countOn?: (date: string) => { tasks: number; events: number };
  allDayOn?: (date: string) => number;
  moreOn?: (date: string) => number;
  picked?: string;
  onPickDay?: (date: string) => void;
  onOpenDay: (date: string) => void;
}) {
  const { wide } = useLayout();
  const onDayPage = layout.head !== null;
  const onMonthPage = !onDayPage && layout.band === null;
  const small = onMonthPage && !wide;
  return (
    <>
      {layout.days.map(({ date, label, box, otherMonth }) =>
        label === null ? null : onMonthPage ? (
          <MonthDay
            key={date}
            date={date}
            label={label}
            square={box}
            today={date === today}
            muted={otherMonth === true}
            small={small}
            counts={countOn?.(date) ?? { tasks: 0, events: 0 }}
            allDay={small && (allDayOn?.(date) ?? 0) > 0}
            picks={onPickDay !== undefined && date !== picked && otherMonth !== true}
            onOpen={() => onOpenDay(date)}
            onPick={() => onPickDay?.(date)}
          />
        ) : (
          <DayHead
            key={date}
            date={date}
            label={label}
            today={date === today}
            tasks={onDayPage ? null : (countOn?.(date).tasks ?? 0)}
            onOpen={onDayPage ? undefined : () => onOpenDay(date)}
          />
        ),
      )}
      {moreOn && !small
        ? layout.days.map(({ date, box }) => {
            const more = moreOn(date);
            return more === 0 ? null : (
              <View key={date} style={[styles.label, styles.more, at(beside(box, onMonthPage))]}>
                <Text style={text.detail}>+{more}</Text>
              </View>
            );
          })
        : null}
    </>
  );
}

function beside(day: Box, inSquare: boolean): Box {
  const slot = inSquare
    ? (monthSquare.slots.at(-1) ?? monthSquare.slots[0])
    : { x: dayColumn.left, y: dayColumn.slots.at(-1) ?? dayColumn.slots[0] };
  const right = inSquare ? day.width : dayColumn.width;
  const x = slot.x + calendarStickerSize.width;
  return { x: day.x + x, y: day.y + slot.y, width: right - x, height: calendarStickerSize.height };
}

function DayHead({
  date,
  label,
  today,
  tasks,
  onOpen,
}: {
  date: string;
  label: Box;
  today: boolean;
  tasks: number | null;
  onOpen?: () => void;
}) {
  const counts = tasks === null ? [] : describeCounts({ tasks, events: 0 });
  const { head } = calendarPrint;
  return (
    <OpensDay date={date} counts={counts} box={label} onOpen={onOpen}>
      <DayNumber
        date={date}
        today={today}
        look={head.date}
        disc={head.today}
        at={{ number: printedAt.head.number, disc: printedAt.head.disc }}
      />
      <Text style={[styles.label, printedAt.head.weekday, textStyle(head.weekday)]}>
        {weekdayOf(date)}
      </Text>
      {counts.map((count) => (
        <Text key={count} style={[styles.label, printedAt.head.count, textStyle(head.count)]}>
          {count}
        </Text>
      ))}
    </OpensDay>
  );
}

function MonthDay({
  date,
  label,
  square,
  today,
  muted,
  small,
  counts,
  allDay,
  picks,
  onOpen,
  onPick,
}: {
  date: string;
  label: Box;
  square: Box;
  today: boolean;
  muted: boolean;
  small: boolean;
  counts: { tasks: number; events: number };
  allDay: boolean;
  /** Whether tapping the date picks the day, rather than opening it. */
  picks: boolean;
  onOpen: () => void;
  onPick: () => void;
}) {
  const prints = small ? calendarPrint.smallSquare : calendarPrint.square;
  const place = small ? printedAt.smallSquare : printedAt.square;
  const within = { x: square.x - label.x, y: square.y - label.y };
  const marked = [
    { kind: "tasks", mark: styles.taskMark, count: counts.tasks },
    { kind: "events", mark: styles.eventMark, count: counts.events },
  ].filter(({ count }) => count > 0);
  const described = describeCounts(counts);
  return (
    <>
      {allDay ? (
        <View
          style={[
            styles.allDay,
            {
              left: square.x + printedAt.smallSquare.allDay.x,
              top: square.y + printedAt.smallSquare.allDay.y,
              width: printedAt.smallSquare.allDay.width,
              height: calendarPrint.smallSquare.allDay.height,
            },
          ]}
        />
      ) : null}
      <OpensDay
        date={date}
        counts={describeCounts(counts)}
        box={label}
        action={picks ? "Pick" : "Open"}
        onOpen={picks ? onPick : onOpen}
      >
        <DayNumber
          date={date}
          today={today}
          muted={muted}
          look={prints.date}
          disc={prints.today}
          at={{
            number: { left: within.x + place.number.left, top: within.y + place.number.top },
            disc: { left: within.x + place.disc.left, top: within.y + place.disc.top },
          }}
        />
      </OpensDay>
      {described.length === 0 ? null : (
        <View
          style={[
            styles.label,
            styles.counts,
            { gap: prints.countGap },
            {
              left: square.x + place.counts.left,
              top: square.y,
              height: square.height - place.counts.bottom,
            },
          ]}
        >
          {small
            ? marked.map(({ kind, mark, count }) => (
                <View
                  key={kind}
                  style={[styles.marked, { gap: calendarPrint.smallSquare.markGap }]}
                >
                  <View style={mark} />
                  <Text style={textStyle(prints.count)}>{count}</Text>
                </View>
              ))
            : described.map((count) => (
                <Text key={count} style={textStyle(prints.count)}>
                  {count}
                </Text>
              ))}
        </View>
      )}
    </>
  );
}

function DayNumber({
  date,
  today,
  muted = false,
  look,
  disc,
  at: place,
}: {
  date: string;
  today: boolean;
  muted?: boolean;
  look: TextLook;
  disc: { disc: number; size: number };
  at: { number: { left: number; top: number }; disc: { left: number; top: number } };
}) {
  const number = Number(date.slice(8));
  if (!today) {
    return (
      <Text style={[styles.label, place.number, textStyle(look), muted ? styles.muted : null]}>
        {number}
      </Text>
    );
  }
  return (
    <View
      style={[
        styles.label,
        styles.disc,
        place.disc,
        { width: disc.disc, height: disc.disc, borderRadius: radii.round },
      ]}
    >
      <Text style={[textStyle({ ...look, size: disc.size }), textState.reversed]}>{number}</Text>
    </View>
  );
}

function OpensDay({
  date,
  counts,
  box,
  action = "Open",
  onOpen,
  children,
}: {
  date: string;
  counts: readonly string[];
  box: Box;
  /** What tapping it does, which names it for screen readers. */
  action?: "Open" | "Pick";
  onOpen?: () => void;
  children: ReactNode;
}) {
  const press = useStickerDrag(
    { dragged: () => {}, dropped: () => {}, tapped: () => onOpen?.(), cancelled: () => {} },
    true,
  );
  const opens = onOpen !== undefined;
  return (
    <View
      {...(opens ? press : {})}
      accessible={opens}
      accessibilityRole={opens ? "button" : undefined}
      accessibilityLabel={
        opens ? [`${action} ${describeDay(date)}`, ...counts].join(", ") : undefined
      }
      style={[styles.label, styles.day, opens ? styles.opens : null, at(box)]}
    >
      {children}
    </View>
  );
}

const printedAt = {
  head: {
    number: { left: 6, top: 4 },
    disc: { left: 0, top: 0 },
    weekday: { left: 54, top: 14 },
    count: { right: 0, top: 14 },
  },
  square: {
    number: { left: monthSquare.date.x, top: monthSquare.date.y },
    disc: { left: 8, top: 6 },
    counts: { left: monthSquare.counts.x, bottom: 10 },
  },
  smallSquare: {
    number: { left: 10, top: 8 },
    disc: { left: 8, top: 6 },
    counts: { left: 19, bottom: 9 },
    allDay: { x: 19, y: 76, width: 202 },
  },
} as const;

function at(box: Box) {
  return { left: box.x, top: box.y, width: box.width, height: box.height };
}

const small = calendarPrint.smallSquare;

const styles = StyleSheet.create({
  label: { position: "absolute" },
  day: { pointerEvents: "none" },
  opens: { pointerEvents: "auto" },
  disc: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.red,
    overflow: "hidden",
  },
  muted: { color: colours.outline },
  counts: {
    flexDirection: "row",
    alignItems: "flex-end",
    pointerEvents: "none",
  },
  marked: { flexDirection: "row", alignItems: "center" },
  taskMark: {
    width: small.task.size,
    height: small.task.size,
    borderWidth: small.task.line,
    borderRadius: small.task.corner,
    borderColor: colours.label,
  },
  eventMark: {
    width: small.event.width,
    height: small.event.height,
    borderRadius: small.event.corner,
    backgroundColor: colours.label,
  },
  allDay: {
    position: "absolute",
    borderRadius: small.allDay.corner,
    backgroundColor: colours.sticker,
    pointerEvents: "none",
    ...stuck,
  },
  more: { justifyContent: "center", alignItems: "center", pointerEvents: "none" },
});
