import { type ReactNode, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, type TextStyle, View } from "react-native";
import { moveAt } from "../design/motion";
import { DrawnLines, DrawnPicture } from "../design/pictures";
import { clipped, textState } from "../design/styles";
import { colours, paces, pressedRing, radii, struckLine } from "../design/tokens";
import { linesThrough } from "./struck-lines";
import { useTextLines } from "./text-lines";

/** How a task's tick and the line through its title are drawn, each value from 0 to 1. */
export type TickInk = {
  /** The ink of whoever ticked it, kept while it fades, or null while there's nothing to draw. */
  colour: string | null;
  /** How much of the tick is drawn. */
  tick: Animated.Value;
  /** How much of the line through the title is drawn. */
  line: Animated.Value;
  /** How far the title has greyed. */
  done: Animated.Value;
  /** How much of the tick and the line is left as they fade. */
  left: Animated.Value;
};

/** Draws a tick made while it's shown, `ticked` in that colour: the tick at Ink, the line at Strike,
 *  then the title greys at Fade; unticking fades them together at Fade, and a task already ticked
 *  is drawn at once. Ink is a mark, not a move, so it draws with Reduce Motion on too. */
export function useTickInk(ticked: string | null): TickInk {
  const [colour, setColour] = useState(ticked);
  const [ink] = useState(() => {
    const at = ticked === null ? 0 : 1;
    return {
      tick: new Animated.Value(at),
      line: new Animated.Value(at),
      done: new Animated.Value(at),
      left: new Animated.Value(1),
    };
  });
  const was = useRef(ticked);
  if (ticked !== null && ticked !== colour) setColour(ticked);
  useEffect(() => {
    const before = was.current;
    was.current = ticked;
    if ((before === null) === (ticked === null)) return;
    const { tick, line, done, left } = ink;
    if (ticked !== null) {
      tick.setValue(0);
      line.setValue(0);
      left.setValue(1);
      const drawing = Animated.sequence([
        moveAt(tick, 1, paces.ink, false),
        moveAt(line, 1, paces.strike, false),
        moveAt(done, 1, paces.fade, false),
      ]);
      drawing.start();
      return () => drawing.stop();
    }
    const fading = Animated.parallel([
      moveAt(left, 0, paces.fade, false),
      moveAt(done, 0, paces.fade, false),
    ]);
    fading.start(({ finished }) => {
      if (!finished) return;
      setColour(null);
      tick.setValue(0);
      line.setValue(0);
      left.setValue(1);
    });
    return () => fading.stop();
  }, [ticked, ink]);
  return { colour, ...ink };
}

/** A task's round tick, `size` points across, its ring `line` points wide: it sinks into the
 *  paper while `pressed`, at Touch, and its tick is drawn over it in the ink `ink` gives. Lies
 *  where what holds it puts it; screen readers skip it, so what holds it says what it is. */
export function RingTick({
  size,
  line,
  ink,
  pressed,
}: {
  size: number;
  line: number;
  ink: TickInk;
  pressed: boolean;
}) {
  const [sink] = useState(() => new Animated.Value(pressed ? 1 : 0));
  const sunk = useRef(pressed);
  useEffect(() => {
    if (sunk.current === pressed) return;
    sunk.current = pressed;
    const moving = moveAt(sink, pressed ? 1 : 0, paces.touch, false);
    moving.start();
    return () => moving.stop();
  }, [sink, pressed]);
  const box = { width: size, height: size };
  return (
    <View aria-hidden style={box}>
      <Animated.View
        style={[
          styles.ring,
          box,
          {
            borderWidth: line,
            transform: [
              {
                scale: sink.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, pressedRing.shrink],
                }),
              },
            ],
          },
        ]}
      >
        <Animated.View style={[styles.fill, { opacity: sink }]} />
      </Animated.View>
      {ink.colour === null ? null : (
        <Animated.View style={[styles.over, { opacity: ink.left }]}>
          <DrawnPicture picture="tick" size={size} colour={ink.colour} drawn={ink.tick} />
        </Animated.View>
      )}
    </View>
  );
}

/** A task's title, `text`, set as `look`, with a line drawn through each of its lines in the ink
 *  `ink` gives, greying to done's colour as it's done, cut short after `numberOfLines` when given.
 *  `children` is what it shows, if more than its title, such as a time before it. */
export function StruckTitle({
  text,
  look,
  ink,
  numberOfLines,
  children = text,
}: {
  text: string;
  look: TextStyle;
  ink: TickInk;
  numberOfLines?: number;
  children?: ReactNode;
}) {
  const { lines, props } = useTextLines(ink.colour !== null, text);
  const colour = ink.done.interpolate({
    inputRange: [0, 1],
    outputRange: [look.color as string, textState.done.color],
  });
  return (
    <View>
      <Animated.Text {...props} style={[look, { color: colour }]} numberOfLines={numberOfLines}>
        {children}
      </Animated.Text>
      {ink.colour === null || lines.length === 0 ? null : (
        <Animated.View style={[styles.over, { opacity: ink.left }]}>
          <DrawnLines
            lines={linesThrough(lines)}
            width={struckLine.width}
            colour={ink.colour}
            drawn={ink.line}
          />
        </Animated.View>
      )}
    </View>
  );
}

/** The line through a task's title as it's typed in a field over it, `text` set as `look`, drawn
 *  in the ink `ink` gives: the words shown are the field's, and those set here only find where the
 *  line goes, unseen. */
export function StrikeThrough({
  text,
  look,
  ink,
}: {
  text: string;
  look: TextStyle;
  ink: TickInk;
}) {
  const { lines, props } = useTextLines(ink.colour !== null, text);
  if (ink.colour === null) return null;
  return (
    <View aria-hidden style={styles.through}>
      <Animated.Text {...props} style={[look, styles.unseen]}>
        {text}
      </Animated.Text>
      {lines.length === 0 ? null : (
        <Animated.View style={[styles.over, { opacity: ink.left }]}>
          <DrawnLines
            lines={linesThrough(lines)}
            width={struckLine.width}
            colour={ink.colour}
            drawn={ink.line}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  through: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
  unseen: { opacity: 0 },
  ring: { borderRadius: radii.round, borderColor: colours.faint, ...clipped },
  fill: { flex: 1, backgroundColor: pressedRing.fill },
  over: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
});
