import {
  type Box,
  type CalendarLayout,
  calendarStickerSize,
  dayColumn,
  monthSquare,
} from "@foyer/shared";
import { type ReactNode, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { stuck, text, textState, useLayout } from "../design/styles";
import { calendarPrint, colours, type TextLook, textStyle } from "../design/tokens";
import { describeDay, weekdayOf } from "../page/calendar-date";
import { usePageTurning } from "../page/page-turning";
import { useStickerDrag } from "../page/sticker-drag";
import { useHousehold } from "../shell/household";
import { useInFront } from "../shell/in-front";
import { allDayOn, countsByDay, describeCounts, moreInHead } from "./day-stickers";
import { otherEventsByDay } from "./painted-blocks";
import { FadingRing, TodayRing, useFirstLook } from "./today-ring";

/** What a calendar page prints in words for each day, in its points, as `DayHead` and `MonthDay`
 *  say: its date, which `onOpenDay` opens, or `onPickDay` picks on a month unless it's `picked`,
 *  its weekday, how many tasks and events it has, and its all-day events past its last slot.
 *  `still` rings today as it rests, without its first look, as on a paper beside the shown one. */
export function CalendarLabels({
  layout,
  today,
  picked,
  onPickDay,
  onOpenDay,
  still = false,
}: {
  layout: CalendarLayout;
  today: string;
  picked?: string;
  onPickDay?: (date: string) => void;
  onOpenDay?: (date: string) => void;
  still?: boolean;
}) {
  const { state } = useHousehold();
  const { wide } = useLayout();
  const onDayPage = layout.head !== null;
  const onMonthPage = !onDayPage && layout.band === null;
  const small = onMonthPage && !wide;
  const place = onDayPage ? "day" : onMonthPage ? "month" : "week";
  const inFront = useInFront();
  const turning = usePageTurning()?.moving === true;
  const shown = inFront && !turning && !still;
  const before = useFirstLook(place, shown ? today : null);
  const ringOf = (date: string): Ring =>
    date === today ? (before ? "drawn" : "still") : date === before ? "fading" : null;
  const { items, stickers, otherEvents } = state;
  const counts = useMemo(
    () => (onDayPage ? noCounts : countsByDay(items.values(), stickers.values())),
    [onDayPage, items, stickers],
  );
  const others = useMemo(
    () =>
      onMonthPage
        ? otherEventsByDay(
            otherEvents.values(),
            layout.days.map(({ date }) => date),
          )
        : noOthers,
    [onMonthPage, otherEvents, layout],
  );
  const countOn = (date: string) => {
    const { tasks, events } = counts.get(date) ?? nothingOn;
    return { tasks, events: events + (others.get(date) ?? 0) };
  };
  return (
    <>
      {layout.days.map(({ date, label, box, otherMonth }) =>
        label === null ? null : onMonthPage ? (
          <MonthDay
            key={date}
            date={date}
            label={label}
            square={box}
            ring={ringOf(date)}
            past={date < today}
            muted={otherMonth === true}
            small={small}
            counts={countOn(date)}
            allDay={small && allDayOn(date, stickers.values()) > 0}
            picks={onPickDay !== undefined && date !== picked && otherMonth !== true}
            onOpen={onOpenDay && (() => onOpenDay(date))}
            onPick={() => onPickDay?.(date)}
          />
        ) : (
          <DayHead
            key={date}
            date={date}
            label={label}
            ring={ringOf(date)}
            past={date < today}
            tasks={onDayPage ? null : countOn(date).tasks}
            onOpen={onDayPage || !onOpenDay ? undefined : () => onOpenDay(date)}
          />
        ),
      )}
      {small
        ? null
        : layout.days.map(({ date, box }) => {
            const more = moreInHead(date, stickers.values());
            return more === 0 ? null : (
              <View key={date} style={[styles.label, styles.more, at(beside(box, onMonthPage))]}>
                <Text style={text.detail}>+{more}</Text>
              </View>
            );
          })}
    </>
  );
}

const nothingOn = { tasks: 0, events: 0 };

const noCounts: ReadonlyMap<string, typeof nothingOn> = new Map();

const noOthers: ReadonlyMap<string, number> = new Map();

function beside(day: Box, inSquare: boolean): Box {
  const slot = inSquare
    ? (monthSquare.slots.at(-1) ?? monthSquare.slots[0])
    : { x: dayColumn.left, y: dayColumn.slots.at(-1) ?? dayColumn.slots[0] };
  const right = inSquare ? day.width : dayColumn.width;
  const x = slot.x + calendarStickerSize.width;
  return { x: day.x + x, y: day.y + slot.y, width: right - x, height: calendarStickerSize.height };
}

type Ring = "still" | "drawn" | "fading" | null;

function DayHead({
  date,
  label,
  ring,
  past,
  tasks,
  onOpen,
}: {
  date: string;
  label: Box;
  ring: Ring;
  past: boolean;
  tasks: number | null;
  onOpen?: () => void;
}) {
  const counts = tasks === null ? [] : describeCounts({ tasks, events: 0 });
  const { head } = calendarPrint;
  return (
    <OpensDay date={date} counts={counts} box={label} onOpen={onOpen}>
      <DayNumber
        date={date}
        ring={ring}
        past={past}
        look={head.date}
        today={head.today}
        at={{ number: printedAt.head.number, box: printedAt.head.box }}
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
  ring,
  past,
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
  ring: Ring;
  past: boolean;
  muted: boolean;
  small: boolean;
  counts: { tasks: number; events: number };
  allDay: boolean;
  picks: boolean;
  onOpen?: () => void;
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
          ring={ring}
          past={past}
          muted={muted}
          look={prints.date}
          today={prints.today}
          at={{
            number: { left: within.x + place.number.left, top: within.y + place.number.top },
            box: { left: within.x + place.box.left, top: within.y + place.box.top },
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
  ring,
  past,
  muted = false,
  look,
  today,
  at: place,
}: {
  date: string;
  ring: Ring;
  past: boolean;
  muted?: boolean;
  look: TextLook;
  today: { box: number; width: number; height: number; stroke: number };
  at: { number: { left: number; top: number }; box: { left: number; top: number } };
}) {
  const number = Number(date.slice(8));
  const circled = ring === "still" || ring === "drawn";
  if (!circled) {
    return (
      <>
        {ring === "fading" ? (
          <View style={[styles.label, place.box, { width: today.box, height: today.box }]}>
            <FadingRing width={today.width} height={today.height} stroke={today.stroke} />
          </View>
        ) : null}
        <Text
          style={[
            styles.label,
            place.number,
            textStyle(look),
            muted ? styles.muted : past ? textState.past : null,
          ]}
        >
          {number}
        </Text>
      </>
    );
  }
  return (
    <View style={[styles.label, styles.today, place.box, { width: today.box, height: today.box }]}>
      <Text style={[textStyle(look), textState.alert, textState.chosen]}>{number}</Text>
      <TodayRing
        width={today.width}
        height={today.height}
        stroke={today.stroke}
        drawing={ring === "drawn"}
      />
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
  action?: "Open" | "Pick";
  onOpen?: () => void;
  children: ReactNode;
}) {
  const press = useStickerDrag(
    { dragged: () => {}, dropped: () => {}, tapped: () => onOpen?.(), cancelled: () => {} },
    true,
    "never",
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
    box: { left: 0, top: 0 },
    weekday: { left: 54, top: 14 },
    count: { right: 0, top: 14 },
  },
  square: {
    number: { left: monthSquare.date.x, top: monthSquare.date.y },
    box: { left: 9, top: 5 },
    counts: { left: monthSquare.counts.x, bottom: 10 },
  },
  smallSquare: {
    number: { left: 10, top: 8 },
    box: { left: 16, top: 4 },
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
  today: { alignItems: "center", justifyContent: "center", overflow: "visible" },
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
