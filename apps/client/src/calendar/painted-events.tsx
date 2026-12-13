import type { CalendarLayout } from "@foyer/shared";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { clipped } from "../design/styles";
import { calendarPrint, colours, textStyle } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { type PaintMeasures, paintedBlocks } from "./painted-blocks";

const { painted } = calendarPrint;
const label = textStyle(painted.label);
const measures: PaintMeasures = {
  inset: painted.inset,
  padding: painted.padding,
  line: Number(label.lineHeight),
  fromDate: painted.fromDate,
  fromSmallDate: painted.fromSmallDate,
};

/** The events of the member's other calendars, painted on a calendar page as washes of time already
 *  taken, under everything on it, with their times and titles printed on them. They're part of the
 *  paper: nothing on them can be tapped, moved or opened. `small` on a month too small to print
 *  on. */
export function PaintedEvents({
  layout,
  small = false,
}: {
  layout: CalendarLayout;
  small?: boolean;
}) {
  const { state } = useHousehold();
  const events = state.otherEvents;
  const blocks = useMemo(
    () => paintedBlocks(layout, events.values(), measures, small),
    [layout, events, small],
  );
  return (
    <>
      {blocks.map(({ key, box, lines }) => (
        <View
          key={key}
          style={[styles.block, { left: box.x, top: box.y, width: box.width, height: box.height }]}
        >
          {lines.map((line) => (
            <Text key={line} style={styles.line} numberOfLines={1}>
              {line}
            </Text>
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  block: {
    position: "absolute",
    backgroundColor: colours.painted,
    borderLeftColor: colours.paintedEdge,
    borderLeftWidth: painted.edge,
    borderRadius: painted.corner,
    paddingHorizontal: painted.padding,
    paddingVertical: painted.padding / 2,
    pointerEvents: "none",
    ...clipped,
  },
  line: label,
});
