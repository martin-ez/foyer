import {
  a4Portrait,
  type CalendarLayout,
  dayTimeline,
  heightOfTime,
  minutesOf,
} from "@foyer/shared";
import { StyleSheet, Text, View } from "react-native";
import { text } from "../design/styles";
import { colours, lines, radii, sizes, textLooks } from "../design/tokens";
import { describeHour, describeTime, minutesIntoLocalDay, weekdayOf } from "../page/calendar-date";
import { useSheetScale } from "../page/page-scale";
import { useMinute } from "./use-minute";

/** What the Calendar prints around its page rather than on it, in the page's points, at their size
 *  on the screen: the hours beside a day's page and a week's columns, the weekdays over a month's
 *  days, and on today the line of now across its day, between the first and last hours. */
export function AroundCalendarPage({ layout, today }: { layout: CalendarLayout; today: string }) {
  const scale = useSheetScale();
  const now = useMinute();
  const timeline = layout.timeline ?? (layout.band ? weekTimeline : null);
  const minutes = minutesIntoLocalDay(now, today);
  const todayOnPage = layout.days.find(({ date }) => date === today);
  const nowShown =
    timeline && todayOnPage && minutes >= timeline.from && minutes <= timeline.to
      ? { box: todayOnPage.box, y: heightOfTime(timeline, minutes) }
      : null;
  const { width: hourWidth, gap } = sizes.aroundPage.hours;
  const { above, inset } = sizes.aroundPage.weekdays;
  const firstWeek = timeline ? [] : layout.days.slice(0, 7);
  const dot = sizes.aroundPage.now / scale;
  const stroke = lines.stroke / scale;

  return (
    <>
      {timeline?.hours.map(({ time, y }) => (
        <View
          key={time}
          style={[
            styles.hour,
            { left: -(hourWidth + gap) / scale, top: y, width: hourWidth / scale },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[text.hour, styles.unshrunk, { fontSize: textLooks.hour.size / scale }]}
          >
            {describeHour(minutesOf(time))}
          </Text>
        </View>
      ))}
      {firstWeek.map(({ date, box }) => (
        <Text
          key={date}
          numberOfLines={1}
          style={[
            styles.weekday,
            text.weekday,
            { left: box.x + inset / scale, top: -above / scale },
            { fontSize: textLooks.weekday.size / scale },
          ]}
        >
          {weekdayOf(date, undefined, true)}
        </Text>
      ))}
      {nowShown ? (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Now, ${describeTime(minutes)}`}
          style={[
            styles.now,
            {
              left: nowShown.box.x + nowStart,
              top: nowShown.y - stroke / 2,
              width: nowShown.box.width - nowStart,
              height: stroke,
            },
          ]}
        >
          <View
            style={[
              styles.nowDot,
              { left: -dot / 2, top: (stroke - dot) / 2, width: dot, height: dot },
            ]}
          />
        </View>
      ) : null}
    </>
  );
}

const weekTimeline = dayTimeline(a4Portrait);

/** How far right of its day's left edge the line of now starts, in the page's points. */
const nowStart = 8;

const styles = StyleSheet.create({
  hour: {
    position: "absolute",
    height: 0,
    justifyContent: "center",
    alignItems: "flex-end",
    overflow: "visible",
  },
  unshrunk: { flexShrink: 0 },
  weekday: { position: "absolute" },
  now: { position: "absolute", backgroundColor: colours.red, overflow: "visible" },
  nowDot: { position: "absolute", borderRadius: radii.round, backgroundColor: colours.red },
});
