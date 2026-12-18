import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ReactNode } from "react";
import { Animated, StyleSheet, Text, type TextStyle, View } from "react-native";
import { useLift } from "../design/motion";
import { textState } from "../design/styles";
import {
  colours,
  families,
  liftedLine,
  spacing,
  lines as strokes,
  weights,
} from "../design/tokens";
import { KindMark } from "../tasks/list-row";
import { RingTick, useTickInk } from "../tasks/tick-ink";
import type { LineLook, LineLooks } from "./line-editor";
import { isTyped, type Line, strikes } from "./lines";

/** How a line's words are set as `look`, in the place's `looks`, greyed once it's `done`, and
 *  written in `ink` when it isn't the looks' own. */
export function wordsOf(
  look: LineLook,
  looks: LineLooks,
  done: boolean,
  ink: string | null = null,
): TextStyle {
  return {
    fontSize: look.size,
    lineHeight: look.lineHeight,
    fontFamily: look.family ?? looks.family,
    color: done ? textState.done.color : (ink ?? look.colour ?? looks.colour),
    fontWeight: look.weight ?? (look.bold ? weights.bold : weights.regular),
    letterSpacing: look.letterSpacing,
    textTransform: look.capitals ? "uppercase" : undefined,
  };
}

/** The words of lines lifted off the others, each with its mark from `markers`, as the place sets
 *  them, stepped in from the first as they lie under it, with who ticked a task from `doneBy`.
 *  Drawn with views alone, so it can follow a finger anywhere. */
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
          done={strikes(line) ? doneBy(line.id) : null}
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
  const words = wordsOf(look, looks, done !== null);
  const marked = line.kind === "task" || !isTyped(line.kind) || marker !== null;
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
          ) : !isTyped(line.kind) ? (
            <KindMark kind={line.kind === "note" ? ItemKind.NOTE : ItemKind.EVENT} />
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
