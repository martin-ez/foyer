import {
  a4Portrait,
  type Box,
  type CalendarLayout,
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
 *  day from a week or a month; on a month, each weekday's name on its first date and each day's
 *  counts, by `countOn`; and the hours, on a day's timeline and a week's first column. */
export function CalendarLabels({
  layout,
  today,
  countOn,
  onOpenDay,
}: {
  layout: CalendarLayout;
  today: string;
  countOn?: (date: string) => { tasks: number; events: number };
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
      {hours?.map(({ time, label }) => (
        <View key={time} style={[styles.label, styles.hour, at(label)]}>
          <Text style={styles.hourName}>{describeTime(minutesOf(time))}</Text>
        </View>
      ))}
    </>
  );
}

const weekHours = dayTimeline(a4Portrait).hours;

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
