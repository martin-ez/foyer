import type { Box, CalendarLayout } from "@foyer/shared";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Hatching } from "../design/pictures";
import { clipped } from "../design/styles";
import { calendarPrint, colours, lines, textStyle } from "../design/tokens";
import { useSheetScale } from "../page/page-scale";
import { useHousehold } from "../shell/household";
import {
  type PaintedBlock,
  type PaintedWords,
  type PaintMeasures,
  paintedBlocks,
} from "./painted-blocks";

const { painted } = calendarPrint;
const titleLook = textStyle(painted.title);
const timeLook = textStyle(painted.time);
const measures: PaintMeasures = {
  inset: painted.inset,
  padding: painted.padding,
  title: Number(titleLook.lineHeight),
  time: Number(timeLook.lineHeight),
  fromDate: painted.fromDate,
  fromSmallDate: painted.fromSmallDate,
};

/** The events of the member's other calendars, shaded on a calendar page in pencil as time already
 *  taken, under everything on it, as part of the paper that nothing can tap, move or open. `small`
 *  on a month too small to print on. */
export function PaintedEvents({
  layout,
  small = false,
}: {
  layout: CalendarLayout;
  small?: boolean;
}) {
  const { state } = useHousehold();
  const scale = useSheetScale();
  const events = state.otherEvents;
  const blocks = useMemo(
    () => paintedBlocks(layout, events.values(), measures, small),
    [layout, events, small],
  );
  return (
    <>
      {blocks.map((block) => (
        <Shaded key={block.key} block={block} scale={scale} />
      ))}
    </>
  );
}

function Shaded({
  block: { key, box, words, above },
  scale,
}: {
  block: PaintedBlock;
  scale: number;
}) {
  const stroke = lines.hairline / scale;
  const [written, setWritten] = useState<Box | null>(null);
  const around = painted.padding / 2;
  const clear =
    words === null || written === null
      ? undefined
      : {
          x: 0,
          y: 0,
          width: written.x + written.width + around,
          height: written.y + written.height + around,
        };
  return (
    <View
      style={[
        styles.block,
        {
          left: box.x,
          top: box.y,
          width: box.width,
          height: box.height,
          borderWidth: stroke,
          paddingTop: above,
        },
      ]}
    >
      <Hatching
        width={box.width}
        height={box.height}
        apart={painted.apart / scale}
        stroke={stroke}
        colour={colours.shading}
        seed={key}
        clear={clear}
      />
      {words === null ? null : (
        <View style={styles.words} onLayout={({ nativeEvent }) => setWritten(nativeEvent.layout)}>
          <Words words={words} />
        </View>
      )}
    </View>
  );
}

function Words({ words }: { words: NonNullable<PaintedWords> }) {
  if ("lines" in words) {
    return (
      <>
        {words.lines.map(({ time, title }, index) => (
          <Text
            // biome-ignore lint/suspicious/noArrayIndexKey: a day's events keep their order.
            key={index}
            style={[styles.title, styles.inSquare]}
            numberOfLines={1}
          >
            {time === "" ? null : <Text style={styles.time}>{time} </Text>}
            {title}
          </Text>
        ))}
        {words.more > 0 ? (
          <Text style={styles.time} numberOfLines={1}>
            +{words.more} more
          </Text>
        ) : null}
      </>
    );
  }
  return (
    <>
      <Text style={styles.title} numberOfLines={1}>
        {words.title}
      </Text>
      {words.time === null ? null : (
        <Text style={styles.time} numberOfLines={1}>
          {words.time}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  block: {
    position: "absolute",
    borderColor: colours.shading,
    borderRadius: painted.corner,
    paddingHorizontal: painted.padding,
    pointerEvents: "none",
    ...clipped,
  },
  words: { position: "relative", alignSelf: "flex-start", maxWidth: "100%" },
  title: titleLook,
  time: timeLook,
  inSquare: { fontSize: timeLook.fontSize, lineHeight: timeLook.lineHeight },
});
