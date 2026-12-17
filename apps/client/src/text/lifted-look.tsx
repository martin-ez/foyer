import type { ReactNode } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useLift } from "../design/motion";
import {
  colours,
  families,
  liftedLine,
  spacing,
  lines as strokes,
  weights,
} from "../design/tokens";
import { RingTick, useTickInk } from "../tasks/tick-ink";
import type { LineLooks } from "./line-editor";
import type { Line } from "./lines";

/** The words of lines lifted off the others, each with its mark, as the place sets them, stepped
 *  in from the first as they lie under it. `markers` gives each line's mark, and `doneBy` who ticked
 *  a task. Drawn with views alone, so it can follow a finger anywhere. */
export function LiftedWords({
  lines,
  markers,
  looks,
  doneBy,
}: {
  lines: readonly Line[];
  markers: readonly (string | null)[];
  looks: LineLooks;
  doneBy: (lineId: string) => string | null;
}) {
  const from = lines[0]?.depth ?? 0;
  return (
    <View>
      {lines.map((line, index) => (
        <LiftedLine
          key={line.id}
          line={line}
          first={index === 0}
          marker={markers[index] ?? null}
          looks={looks}
          stepped={line.depth - from}
          done={line.kind === "task" ? doneBy(line.id) : null}
        />
      ))}
    </View>
  );
}

/** A slip of sticker paper holding lines lifted off the others, `held` up in the hand as a sticker
 *  is, or landing where they go. Its corners are round to half a line `row` high. */
export function LiftedSlip({
  held,
  row,
  children,
}: {
  held: boolean;
  row: number;
  children: ReactNode;
}) {
  const lift = useLift(held, { rest: "printed", hold: liftedLine });
  const radius = row / 2 + spacing.extraSmall;
  return (
    <Animated.View style={[styles.slip, { borderRadius: radius }, lift]}>{children}</Animated.View>
  );
}

function LiftedLine({
  line,
  first,
  marker,
  looks,
  stepped,
  done,
}: {
  line: Line;
  first: boolean;
  marker: string | null;
  looks: LineLooks;
  stepped: number;
  done: string | null;
}) {
  const look = looks.of(line.kind);
  const ink = useTickInk(done);
  const words = {
    fontSize: look.size,
    lineHeight: look.lineHeight,
    fontFamily: looks.family,
    color: looks.colour,
    fontWeight: look.bold ? weights.bold : weights.regular,
  };
  const marked = line.kind === "task" || marker !== null;
  return (
    <View
      style={[
        styles.row,
        {
          marginTop: first ? 0 : look.above,
          paddingLeft: stepped * looks.step,
          top: look.drop,
        },
      ]}
    >
      {marked ? (
        <View style={[styles.mark, { width: looks.marker, height: look.lineHeight }]}>
          {line.kind === "task" ? (
            <RingTick size={looks.ring} line={strokes.stroke} ink={ink} pressed={false} />
          ) : (
            <Text style={[styles.marker, words]}>{marker}</Text>
          )}
        </View>
      ) : null}
      <Text style={[styles.words, words]}>{line.text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  slip: {
    backgroundColor: colours.sticker,
    paddingVertical: spacing.extraSmall,
    paddingHorizontal: spacing.small,
  },
  row: { flexDirection: "row" },
  mark: { justifyContent: "center" },
  marker: { fontFamily: families.typed },
  words: { flex: 1 },
});
