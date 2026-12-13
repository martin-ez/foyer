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
};

/** The events of the member's other calendars, shaded in pencil on a day's or a week's page as
 *  time already taken, under everything on it, as part of the paper that nothing can tap, move or
 *  open. */
export function PaintedEvents({ layout }: { layout: CalendarLayout }) {
  const { state } = useHousehold();
  const scale = useSheetScale();
  const events = state.otherEvents;
  const blocks = useMemo(() => paintedBlocks(layout, events.values(), measures), [layout, events]);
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
        faded={colours.shadingFaded}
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
  return (
    <>
      <Text style={words.small ? [styles.title, styles.small] : styles.title} numberOfLines={1}>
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
    borderStyle: "dashed",
    borderRadius: painted.corner,
    paddingHorizontal: painted.padding,
    pointerEvents: "none",
    ...clipped,
  },
  words: { position: "relative", alignSelf: "flex-start", maxWidth: "100%" },
  title: titleLook,
  time: timeLook,
  small: { fontSize: timeLook.fontSize, lineHeight: timeLook.lineHeight },
});
