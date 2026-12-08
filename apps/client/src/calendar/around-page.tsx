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
import {
  describeHour,
  describeTime,
  localToday,
  minutesIntoLocalDay,
  weekdayOf,
} from "../page/calendar-date";
import { useSheetRoom, useSheetScale } from "../page/page-scale";
import { useMinute } from "./use-minute";

/** What the Calendar prints around its page, in the page's points at their size on the screen:
 *  the hours beside a day or a week, where they have room, the weekdays over a month, a ring
 *  around the day `picked` on a month, and the line of now across today, between its first and
 *  last hours. Hours `held` stay in the room beside the page as it moves left under them, over
 *  the desk, as a week's do on a phone. */
export function AroundCalendarPage({
  layout,
  picked,
  held = false,
}: {
  layout: CalendarLayout;
  picked?: string;
  held?: boolean;
}) {
  const scale = useSheetScale();
  const room = useSheetRoom();
  const hoursAt = held ? room.at : 0;
  const under = held && room.at > 0 ? room : null;
  const reach = layout.band
    ? layout.band.y + layout.band.height
    : Math.max(0, ...layout.days.map(({ box }) => box.y + box.height));
  const now = useMinute();
  const today = localToday(new Date(now));
  const timeline = layout.timeline ?? (layout.band ? weekTimeline : null);
  const minutes = minutesIntoLocalDay(now, today);
  const todayOnPage = layout.days.find(({ date }) => date === today);
  const nowShown =
    timeline && todayOnPage && minutes >= timeline.from && minutes <= timeline.to
      ? { box: todayOnPage.box, y: heightOfTime(timeline, minutes) }
      : null;
  const { width: hourWidth, gap, apart } = sizes.aroundPage.hours;
  const [first, second] = timeline?.hours ?? [];
  const hoursFit = first && second ? (second.y - first.y) * scale >= apart : false;
  const { above, inset } = sizes.aroundPage.weekdays;
  const firstWeek = timeline ? [] : layout.days.slice(0, 7);
  const dot = sizes.aroundPage.now / scale;
  const stroke = lines.stroke / scale;
  const ring = lines.writing / scale;
  const pickedDay = timeline ? undefined : layout.days.find(({ date }) => date === picked);

  return (
    <>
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
      {pickedDay ? (
        <View
          style={[
            styles.ring,
            {
              left: pickedDay.box.x - ring,
              top: pickedDay.box.y - ring,
              width: pickedDay.box.width + ring * 2,
              height: pickedDay.box.height + ring * 2,
              borderWidth: ring,
            },
          ]}
        />
      ) : null}
      {nowShown ? (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Now, ${describeTime(minutes)}`}
          style={[
            styles.now,
            {
              left: nowShown.box.x + nowLineIndent,
              top: nowShown.y - stroke / 2,
              width: nowShown.box.width - nowLineIndent,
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
      {under ? (
        <View
          style={[
            styles.desk,
            {
              left: under.at - under.width / scale,
              top: -reach,
              width: under.width / scale,
              height: reach * 3,
            },
          ]}
        />
      ) : null}
      {(hoursFit ? (timeline?.hours ?? []) : []).map(({ time, y }) => (
        <View
          key={time}
          style={[
            styles.hour,
            { left: hoursAt - (hourWidth + gap) / scale, top: y, width: hourWidth / scale },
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
    </>
  );
}

const weekTimeline = dayTimeline(a4Portrait);

const nowLineIndent = 8;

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
  ring: { position: "absolute", borderColor: colours.strong, overflow: "hidden" },
  desk: { position: "absolute", backgroundColor: colours.surface },
  now: { position: "absolute", backgroundColor: colours.red, overflow: "visible" },
  nowDot: { position: "absolute", borderRadius: radii.round, backgroundColor: colours.red },
});
