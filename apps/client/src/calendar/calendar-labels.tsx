import {
  a4Portrait,
  type Box,
  type CalendarLayout,
  calendarStickerSize,
  dayColumn,
  dayTimeline,
  minutesOf,
  monthSquare,
} from "@foyer/shared";
import { StyleSheet, Text, View } from "react-native";
import { text, textState } from "../design/styles";
import { colours, radii, sizes, spacing } from "../design/tokens";
import { describeDay, describeTime, weekdayOf } from "../page/calendar-date";
import { useStickerDrag } from "../page/sticker-drag";
import { describeCounts } from "./day-stickers";

/** What a calendar page prints in words, in its points: each date, today's marked, which opens its
 *  day from a week or a month; beside a day's last slot, its all-day events past it, by `moreOn`;
 *  on a month, weekdays on their first dates and counts, by `countOn`; and the hours. */
export function CalendarLabels({
  layout,
  today,
  countOn,
  moreOn,
  onOpenDay,
}: {
  layout: CalendarLayout;
  today: string;
  countOn?: (date: string) => { tasks: number; events: number };
  moreOn?: (date: string) => number;
  onOpenDay: (date: string) => void;
}) {
  const onDayPage = layout.head !== null;
  const onMonthPage = !onDayPage && layout.band === null;
  const hours = onDayPage ? layout.timeline?.hours : onMonthPage ? [] : weekHours;
  return (
    <>
      {layout.days.map(({ date, label }) =>
        label ? (
          <DayLabel
            key={date}
            date={date}
            box={label}
            large={!onMonthPage}
            named={!onMonthPage || Number(date.slice(8)) <= 7}
            today={date === today}
            counts={onMonthPage && countOn ? describeCounts(countOn(date)) : []}
            onOpen={onDayPage ? undefined : () => onOpenDay(date)}
          />
        ) : null,
      )}
      {onMonthPage && countOn
        ? layout.days.map(({ date, box }) => {
            const counts = describeCounts(countOn(date));
            const { x, y, width, height } = monthSquare.counts;
            return counts.length === 0 ? null : (
              <View
                key={date}
                style={[
                  styles.label,
                  styles.counts,
                  at({ x: box.x + x, y: box.y + y, width, height }),
                ]}
              >
                {counts.map((count) => (
                  <Text key={count} style={styles.count}>
                    {count}
                  </Text>
                ))}
              </View>
            );
          })
        : null}
      {moreOn
        ? layout.days.map(({ date, box }) => {
            const more = moreOn(date);
            return more === 0 ? null : (
              <View key={date} style={[styles.label, styles.more, at(beside(box, onMonthPage))]}>
                <Text style={styles.count}>+{more}</Text>
              </View>
            );
          })
        : null}
      {hours?.map(({ time, label }) => (
        <View key={time} style={[styles.label, styles.hour, at(label)]}>
          <Text style={styles.hourName}>{describeTime(minutesOf(time))}</Text>
        </View>
      ))}
    </>
  );
}

const weekHours = dayTimeline(a4Portrait).hours;

/** The room right of a day's last slot for all-day events, to its right edge: in a month's square,
 *  or in a day page's left column, which a week's page shows as its day's column. */
function beside(day: Box, inSquare: boolean): Box {
  const slot = inSquare
    ? (monthSquare.slots.at(-1) ?? monthSquare.slots[0])
    : { x: dayColumn.left, y: dayColumn.slots.at(-1) ?? dayColumn.slots[0] };
  const right = inSquare ? day.width : dayColumn.width;
  const x = slot.x + calendarStickerSize.width;
  return { x: day.x + x, y: day.y + slot.y, width: right - x, height: calendarStickerSize.height };
}

function DayLabel({
  date,
  box,
  large,
  named,
  today,
  counts,
  onOpen,
}: {
  date: string;
  box: Box;
  large: boolean;
  named: boolean;
  today: boolean;
  counts: readonly string[];
  onOpen?: () => void;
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
      accessibilityLabel={opens ? [`Open ${describeDay(date)}`, ...counts].join(", ") : undefined}
      style={[styles.label, styles.day, opens ? styles.opens : null, at(box)]}
    >
      <Text
        style={[
          large ? styles.largeNumber : styles.number,
          today ? styles.today : null,
          today && large ? styles.largeToday : null,
        ]}
      >
        {Number(date.slice(8))}
      </Text>
      {named ? <Text style={styles.weekdayName}>{weekdayOf(date)}</Text> : null}
    </View>
  );
}

function at(box: Box) {
  return { left: box.x, top: box.y, width: box.width, height: box.height };
}

const styles = StyleSheet.create({
  label: { position: "absolute" },
  day: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    pointerEvents: "none",
  },
  opens: { pointerEvents: "auto" },
  weekdayName: text.detail,
  counts: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.small,
    pointerEvents: "none",
  },
  count: text.detail,
  more: { justifyContent: "center", alignItems: "center", pointerEvents: "none" },
  hour: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "flex-end",
    pointerEvents: "none",
  },
  hourName: { ...text.detail, flexShrink: 0 },
  number: {
    ...text.heading,
    minWidth: sizes.mark.large,
    height: sizes.mark.large,
    lineHeight: sizes.mark.large,
    textAlign: "center",
    borderRadius: radii.round,
  },
  largeNumber: { ...text.title, minWidth: sizes.mark.large, textAlign: "center" },
  today: { ...textState.reversed, backgroundColor: colours.red, overflow: "hidden" },
  largeToday: { borderRadius: radii.round, paddingHorizontal: spacing.extraSmall },
});
