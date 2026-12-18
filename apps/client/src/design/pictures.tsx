import type { Box } from "@foyer/shared";
import { useMemo } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { hatching, type Line, type Stroke, strokeSpans } from "./strokes";
import { stuck } from "./styles";
import { colours, lines, radii } from "./tokens";

/** What a picture shows: a plus, crosses, a chevron, back, arrows, dots, a calendar's spans,
 *  corners, ticks, a task's ring, an event's ticket, a note's page and tools, the capture's
 *  pictures, a document's lines, a line's tools and grip, an image, and a bill's balance. */
export type PictureName =
  | "add"
  | "addPage"
  | "close"
  | "cross"
  | "down"
  | "back"
  | "previous"
  | "next"
  | "more"
  | "day"
  | "week"
  | "month"
  | "outward"
  | "inward"
  | "tick"
  | "task"
  | "ticket"
  | "text"
  | "sticker"
  | "blank"
  | "dots"
  | "grid"
  | "lines"
  | "pen"
  | "evenLine"
  | "eraser"
  | "note"
  | "send"
  | "calendar"
  | "details"
  | "document"
  | "chosen"
  | "clock"
  | "repeat"
  | "outdent"
  | "indent"
  | "grip"
  | "automatic"
  | "balance"
  | "image";

type Mark =
  | { line: readonly [x1: number, y1: number, x2: number, y2: number]; stroke?: number }
  | { box: readonly [x: number, y: number, width: number, height: number, corner: number] }
  | { dot: readonly [x: number, y: number, radius: number] }
  | { notch: readonly [x: number, y: number, radius: number, into: "left" | "right"] };

const grid = 24;

const pageOutline: Mark[] = [
  { line: [7, 3, 14, 3] },
  { line: [14, 3, 18, 7] },
  { line: [18, 7, 18, 21] },
  { line: [18, 21, 7, 21] },
  { line: [7, 21, 7, 3] },
];
const sheet: Mark = { box: [5, 3, 14, 18, 0] };
const marks = {
  stroke: 2,
  small: 2.6,
  outline: 1.6,
  tick: 2.9,
  arrow: 2.7,
  ruled: 1.3,
  fine: 1.1,
  share: 3.2,
  image: 1.8,
};
const shareRadius = 9.2;

const steppedLines: Mark[] = [
  { line: [4, 5, 20, 5] },
  { line: [11, 10, 20, 10] },
  { line: [11, 14, 20, 14] },
  { line: [4, 19, 20, 19] },
];

function arc(x: number, y: number, radius: number, from: number, to: number): Mark[] {
  const steps = Math.max(Math.ceil(Math.abs(to - from) / arcStep), 1);
  const at = (step: number) => {
    const angle = ((from + ((to - from) * step) / steps) * Math.PI) / 180;
    return [x + radius * Math.cos(angle), y - radius * Math.sin(angle)] as const;
  };
  return Array.from({ length: steps }, (_, step) => {
    const [x1, y1] = at(step);
    const [x2, y2] = at(step + 1);
    return { line: [x1, y1, x2, y2] as const };
  });
}

const arcStep = 20;

function curve(
  from: readonly [number, number],
  first: readonly [number, number],
  second: readonly [number, number],
  to: readonly [number, number],
): Mark[] {
  const at = (step: number) => {
    const t = step / curveSteps;
    const along = (index: 0 | 1) =>
      (1 - t) ** 3 * from[index] +
      3 * (1 - t) ** 2 * t * first[index] +
      3 * (1 - t) * t ** 2 * second[index] +
      t ** 3 * to[index];
    return [along(0), along(1)] as const;
  };
  return Array.from({ length: curveSteps }, (_, step) => ({
    line: [...at(step), ...at(step + 1)] as const,
  }));
}

const curveSteps = 12;

const drawings: Record<Exclude<PictureName, "add" | "close">, { stroke: number; marks: Mark[] }> = {
  cross: {
    stroke: marks.stroke,
    marks: [{ line: [6, 6, 18, 18] }, { line: [18, 6, 6, 18] }],
  },
  down: {
    stroke: marks.stroke,
    marks: [{ line: [6, 9, 12, 15] }, { line: [12, 15, 18, 9] }],
  },
  back: {
    stroke: marks.stroke,
    marks: [{ line: [19, 12, 5, 12] }, { line: [11, 6, 5, 12] }, { line: [5, 12, 11, 18] }],
  },
  previous: {
    stroke: marks.stroke,
    marks: [{ line: [15, 5, 8, 12] }, { line: [8, 12, 15, 19] }],
  },
  next: {
    stroke: marks.stroke,
    marks: [{ line: [9, 5, 16, 12] }, { line: [16, 12, 9, 19] }],
  },
  more: {
    stroke: marks.stroke,
    marks: [{ dot: [5, 12, 1.8] }, { dot: [12, 12, 1.8] }, { dot: [19, 12, 1.8] }],
  },
  day: {
    stroke: marks.outline,
    marks: [
      { box: [6, 3, 12, 18, 1.5] },
      { line: [9, 8, 15, 8] },
      { line: [9, 12, 15, 12] },
      { line: [9, 16, 15, 16] },
    ],
  },
  week: {
    stroke: marks.outline,
    marks: [
      { box: [2.5, 5, 19, 14, 1.5] },
      { line: [7.25, 5, 7.25, 19] },
      { line: [12, 5, 12, 19] },
      { line: [16.75, 5, 16.75, 19] },
    ],
  },
  outward: {
    stroke: marks.stroke,
    marks: [
      { line: [14, 4, 20, 4] },
      { line: [20, 4, 20, 10] },
      { line: [20, 4, 13, 11] },
      { line: [10, 20, 4, 20] },
      { line: [4, 20, 4, 14] },
      { line: [4, 20, 11, 13] },
    ],
  },
  inward: {
    stroke: marks.stroke,
    marks: [
      { line: [4, 14, 10, 14] },
      { line: [10, 14, 10, 20] },
      { line: [10, 14, 3, 21] },
      { line: [20, 10, 14, 10] },
      { line: [14, 10, 14, 4] },
      { line: [14, 10, 21, 3] },
    ],
  },
  addPage: {
    stroke: marks.outline,
    marks: [...pageOutline, { line: [12, 10, 12, 17] }, { line: [8.5, 13.5, 15.5, 13.5] }],
  },
  tick: {
    stroke: marks.tick,
    marks: [{ line: [4, 7.7, 11.3, 16.1] }, { line: [11.3, 16.1, 26.9, -4.3] }],
  },
  task: {
    stroke: marks.outline,
    marks: [{ box: [3, 3, 18, 18, 9] }],
  },
  ticket: {
    stroke: marks.outline,
    marks: [
      { line: [3.6, 6, 20.4, 6] },
      { line: [3.6, 18, 20.4, 18] },
      { line: [3.6, 6, 3.6, 9.6] },
      { line: [3.6, 14.4, 3.6, 18] },
      { line: [20.4, 6, 20.4, 9.6] },
      { line: [20.4, 14.4, 20.4, 18] },
      { notch: [3.6, 12, 2.4, "right"] },
      { notch: [20.4, 12, 2.4, "left"] },
    ],
  },
  text: {
    stroke: marks.stroke,
    marks: [{ line: [6, 5, 18, 5] }, { line: [12, 5, 12, 19] }, { line: [9, 19, 15, 19] }],
  },
  sticker: {
    stroke: marks.outline,
    marks: [
      { box: [2, 7, 20, 10, 5] },
      { line: [12, 9.5, 12, 14.5] },
      { line: [9.5, 12, 14.5, 12] },
    ],
  },
  blank: {
    stroke: marks.outline,
    marks: [sheet],
  },
  dots: {
    stroke: marks.outline,
    marks: [
      sheet,
      ...[8, 12, 16].flatMap((y) => [8, 12, 16].map((x) => ({ dot: [x, y, 0.9] as const }))),
    ],
  },
  grid: {
    stroke: marks.outline,
    marks: [
      sheet,
      ...[9.5, 14.5].map((y) => ({ line: [5, y, 19, y] as const, stroke: marks.fine })),
      ...[9.5, 14.5].map((x) => ({ line: [x, 4, x, 20] as const, stroke: marks.fine })),
    ],
  },
  lines: {
    stroke: marks.outline,
    marks: [
      sheet,
      ...[9, 12.5, 16].map((y) => ({ line: [7, y, 17, y] as const, stroke: marks.ruled })),
    ],
  },
  pen: {
    stroke: marks.outline,
    marks: [
      { line: [4.6, 16.6, 15.6, 5.6] },
      { line: [7.4, 19.4, 18.4, 8.4] },
      { line: [15.6, 5.6, 18.4, 8.4] },
      { line: [4.6, 16.6, 3.5, 20.5] },
      { line: [7.4, 19.4, 3.5, 20.5] },
    ],
  },
  evenLine: {
    stroke: marks.stroke,
    marks: curve([4, 16], [8, 8], [14, 16], [20, 8]),
  },
  eraser: {
    stroke: marks.outline,
    marks: [
      { line: [8, 20, 20, 20] },
      { line: [4, 15, 13, 6] },
      { line: [13, 6, 19, 12] },
      { line: [19, 12, 12, 19] },
      { line: [12, 19, 8, 19] },
      { line: [8, 19, 4, 15] },
      { line: [9, 10, 15, 16] },
    ],
  },
  note: {
    stroke: marks.outline,
    marks: [...pageOutline, { line: [9.5, 12, 15.5, 12] }, { line: [9.5, 15.5, 13.5, 15.5] }],
  },
  send: {
    stroke: marks.arrow,
    marks: [
      { line: [12, 19.5, 12, 4.5] },
      { line: [5.25, 11.25, 12, 4.5] },
      { line: [12, 4.5, 18.75, 11.25] },
    ],
  },
  calendar: {
    stroke: marks.stroke,
    marks: [
      { box: [2.6, 4.3, 18.8, 17.1, 2.6] },
      { line: [2.6, 9.4, 21.4, 9.4] },
      { line: [7.7, 1.7, 7.7, 6] },
      { line: [16.3, 1.7, 16.3, 6] },
    ],
  },
  details: {
    stroke: marks.stroke,
    marks: [
      { line: [4, 6.7, 20, 6.7] },
      { line: [4, 12, 20, 12] },
      { line: [4, 17.3, 13.3, 17.3] },
    ],
  },
  document: {
    stroke: marks.small,
    marks: [{ line: [3, 5, 21, 5] }, { line: [3, 12, 21, 12] }, { line: [3, 19, 13, 19] }],
  },
  chosen: {
    stroke: marks.arrow,
    marks: [{ line: [4.3, 12.9, 9.4, 18] }, { line: [9.4, 18, 19.7, 6] }],
  },
  clock: {
    stroke: marks.stroke,
    marks: [{ box: [3, 3, 18, 18, 9] }, { line: [12, 7, 12, 12] }, { line: [12, 12, 15.4, 14.6] }],
  },
  repeat: {
    stroke: marks.stroke,
    marks: [
      ...arc(12, 12, 7.7, 190, 35),
      { line: [18.7, 2.7, 18.7, 7.4] },
      { line: [18.7, 7.4, 14.1, 7.4] },
      ...arc(12, 12, 7.7, 10, -145),
      { line: [5.3, 21.3, 5.3, 16.6] },
      { line: [5.3, 16.6, 9.9, 16.6] },
    ],
  },
  outdent: {
    stroke: marks.outline,
    marks: [...steppedLines, { line: [8, 9.5, 5, 12] }, { line: [5, 12, 8, 14.5] }],
  },
  indent: {
    stroke: marks.outline,
    marks: [...steppedLines, { line: [4.5, 9.5, 7.5, 12] }, { line: [7.5, 12, 4.5, 14.5] }],
  },
  grip: {
    stroke: marks.outline,
    marks: [
      { dot: [9.5, 7, 1.4] },
      { dot: [14.5, 7, 1.4] },
      { dot: [9.5, 12, 1.4] },
      { dot: [14.5, 12, 1.4] },
      { dot: [9.5, 17, 1.4] },
      { dot: [14.5, 17, 1.4] },
    ],
  },
  automatic: {
    stroke: marks.outline,
    marks: Array.from({ length: 10 }, (_, dash) =>
      arc(12, 12, 9, dash * 36 + 9, dash * 36 + 27),
    ).flat(),
  },
  balance: {
    stroke: marks.outline,
    marks: [
      { line: [3.6, 18, 20.4, 18] },
      { line: [6, 18, 6, 10.8] },
      { line: [12, 18, 12, 7.2] },
      { line: [18, 18, 18, 13.2] },
    ],
  },
  image: {
    stroke: marks.image,
    marks: [
      { box: [3, 5, 18, 14, 1.5] },
      { line: [4, 17, 9.5, 11.5] },
      { line: [9.5, 11.5, 13, 15] },
      { line: [13, 15, 15.5, 12.5] },
      { line: [15.5, 12.5, 20, 17] },
      { box: [14.4, 7.4, 3.2, 3.2, 1.6] },
    ],
  },
  month: {
    stroke: marks.outline,
    marks: [
      { box: [2.5, 5, 19, 14, 1.5] },
      { line: [2.5, 9.67, 21.5, 9.67] },
      { line: [2.5, 14.33, 21.5, 14.33] },
      { line: [8.83, 5, 8.83, 19] },
      { line: [15.17, 5, 15.17, 19] },
    ],
  },
};

/** A picture in `colour`, `size` points square, drawn on a grid of 24 points; for a plus or a
 *  cross, `size` is how long its strokes are. Screen readers skip it, so what it does must be
 *  named on what holds it. */
export function Picture({
  picture,
  size,
  colour,
}: {
  picture: PictureName;
  size: number;
  colour: string;
}) {
  if (picture === "add" || picture === "close") {
    const stroke = { width: size, backgroundColor: colour };
    return (
      <View
        aria-hidden
        style={[
          { width: size, height: size },
          styles.centred,
          picture === "close" ? styles.turned : null,
        ]}
      >
        <View style={[styles.stroke, stroke]} />
        <View style={[styles.stroke, stroke, styles.upright]} />
      </View>
    );
  }
  const drawing = drawings[picture];
  const scale = size / grid;
  const width = drawing.stroke * scale;
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      {drawing.marks.map((mark, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a drawing's marks never change order.
        <View key={index} style={markStyle(mark, scale, width, colour)} />
      ))}
    </View>
  );
}

/** How much of something is done, as a ring `size` points across: its `track` all the way round,
 *  and the share done, from 0 to 1, drawn over it in `colour`, clockwise from the top. Screen
 *  readers skip it, so what it counts must be said beside it. */
export function ShareRing({
  share,
  size,
  colour,
  track,
}: {
  share: number;
  size: number;
  colour: string;
  track: string;
}) {
  const scale = size / grid;
  const width = marks.share * scale;
  const done = Math.max(0, Math.min(1, share));
  const centre = grid / 2;
  const corner = centre - shareRadius;
  const ring: Mark = { box: [corner, corner, shareRadius * 2, shareRadius * 2, shareRadius] };
  const drawn = done > 0 ? arc(centre, centre, shareRadius, 90, 90 - 360 * done) : [];
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <View style={markStyle(ring, scale, width, track)} />
      {drawn.map((mark, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: an arc's marks never change order.
        <View key={index} style={markStyle(mark, scale, width, colour)} />
      ))}
    </View>
  );
}

/** Lines drawn as a hand draws them, `width` points wide with round ends, in `colour`: each from
 *  its first end to its second, one after the other, as `drawn` goes from 0, nothing, to 1, all of
 *  them. Lies over what holds it, from its top-left corner. Screen readers skip it. */
export function DrawnLines({
  lines,
  width,
  colour,
  drawn,
}: {
  lines: readonly Line[];
  width: number;
  colour: string;
  drawn: Animated.AnimatedInterpolation<number>;
}) {
  return (
    <View aria-hidden style={styles.over}>
      {strokeSpans(lines).map(({ line: [x1, y1, x2, y2], length, from, to }, index) => {
        const drawnLength = length + width;
        return (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: a line is only where it is in the set.
            key={index}
            style={[
              styles.lineStart,
              {
                transform: [
                  { translateX: x1 },
                  { translateY: y1 },
                  { rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` },
                  { translateX: -width / 2 },
                  { translateY: -width / 2 },
                ],
              },
            ]}
          >
            <Animated.View
              style={[
                styles.drawnLine,
                {
                  height: width,
                  backgroundColor: colour,
                  width:
                    to > from
                      ? drawn.interpolate({
                          inputRange: [from, to],
                          outputRange: [0, drawnLength],
                          extrapolate: "clamp",
                        })
                      : drawnLength,
                },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

/** A picture of lines alone, such as a tick, drawn as a hand draws it, as `DrawnLines` draws its
 *  lines, in `colour`, `size` points square on a grid of 24 points. */
export function DrawnPicture({
  picture,
  size,
  colour,
  drawn,
}: {
  picture: "tick";
  size: number;
  colour: string;
  drawn: Animated.Value;
}) {
  const drawing = drawings[picture];
  const scale = size / grid;
  const lines = drawing.marks.flatMap((mark): Line[] => {
    if (!("line" in mark)) return [];
    const [x1, y1, x2, y2] = mark.line;
    return [[x1 * scale, y1 * scale, x2 * scale, y2 * scale]];
  });
  return (
    <View style={{ width: size, height: size }}>
      <DrawnLines lines={lines} width={drawing.stroke * scale} colour={colour} drawn={drawn} />
    </View>
  );
}

function markStyle(mark: Mark, scale: number, drawnWidth: number, colour: string) {
  const width = "line" in mark && mark.stroke !== undefined ? mark.stroke * scale : drawnWidth;
  if ("line" in mark) {
    const [x1, y1, x2, y2] = mark.line;
    const length = Math.hypot(x2 - x1, y2 - y1) * scale + width;
    return {
      position: "absolute",
      left: ((x1 + x2) / 2) * scale - length / 2,
      top: ((y1 + y2) / 2) * scale - width / 2,
      width: length,
      height: width,
      borderRadius: radii.round,
      backgroundColor: colour,
      transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
    } as const;
  }
  if ("box" in mark) {
    const [x, y, boxWidth, boxHeight, corner] = mark.box;
    return {
      position: "absolute",
      left: x * scale - width / 2,
      top: y * scale - width / 2,
      width: boxWidth * scale + width,
      height: boxHeight * scale + width,
      borderWidth: width,
      borderColor: colour,
      borderRadius: corner * scale + width / 2,
    } as const;
  }
  if ("notch" in mark) {
    const [x, y, radius, into] = mark.notch;
    const curve = radius * scale + width / 2;
    return {
      position: "absolute",
      left: (into === "right" ? x : x - radius) * scale - width / 2,
      top: (y - radius) * scale - width / 2,
      width: radius * scale + width,
      height: radius * 2 * scale + width,
      borderColor: colour,
      borderTopWidth: width,
      borderBottomWidth: width,
      ...(into === "right"
        ? { borderRightWidth: width, borderTopRightRadius: curve, borderBottomRightRadius: curve }
        : { borderLeftWidth: width, borderTopLeftRadius: curve, borderBottomLeftRadius: curve }),
    } as const;
  }
  const [x, y, radius] = mark.dot;
  return {
    position: "absolute",
    left: (x - radius) * scale,
    top: (y - radius) * scale,
    width: radius * 2 * scale,
    height: radius * 2 * scale,
    borderRadius: radii.round,
    backgroundColor: colour,
  } as const;
}

/** A ring drawn around something as if by pen, such as around today, `width` by `height` points
 *  and `stroke` wide: a loop from its top, round once and a little more. Given `drawn`, it's drawn
 *  as a hand draws it, as `drawn` goes from 0 to 1. Screen readers skip it. */
export function HandRing({
  width,
  height,
  colour,
  stroke = lines.stroke,
  drawn,
}: {
  width: number;
  height: number;
  colour: string;
  stroke?: number;
  drawn?: Animated.Value;
}) {
  const points = Array.from({ length: ringSteps + 1 }, (_, step) => {
    const along = step / ringSteps;
    const angle = ringStart + along * ringTurn;
    const reach = 1 - ringCloses * along + ringWobble * Math.sin(3 * angle);
    return [
      width / 2 + (width / 2 - stroke) * reach * Math.cos(angle),
      height / 2 + (height / 2 - stroke) * reach * Math.sin(angle),
    ] as const;
  });
  const ring = points.slice(1).map(([x2, y2], step): Line => {
    const [x1, y1] = points[step] ?? [x2, y2];
    return [x1, y1, x2, y2];
  });
  return (
    <View aria-hidden style={[styles.over, { width, height }]}>
      {drawn ? (
        <DrawnLines lines={ring} width={stroke} colour={colour} drawn={drawn} />
      ) : (
        ring.map((line, step) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: a ring's lines never change order.
            key={step}
            style={markStyle({ line }, 1, stroke, colour)}
          />
        ))
      )}
    </View>
  );
}

const ringSteps = 40;
const ringStart = -Math.PI * 0.42;
const ringTurn = Math.PI * 2.3;
const ringCloses = 0.07;
const ringWobble = 0.025;

/** A scribble over what can't be seen, such as a hidden sticker's contents: a zigzag across a box
 *  `width` by `height` points, as deep and as dense as the box is tall. Screen readers skip it. */
export function Scribble({
  width,
  height,
  colour,
}: {
  width: number;
  height: number;
  colour: string;
}) {
  const depth = height * scribbleShareOfHeight.depth;
  const step = height * scribbleShareOfHeight.step;
  const from = height * scribbleShareOfHeight.inset;
  const steps = Math.max(Math.floor((width - 2 * from) / step), 0);
  const top = (height - depth) / 2;
  return (
    <View aria-hidden style={[styles.over, { width, height }]}>
      {Array.from({ length: steps }, (_, index) => {
        const x = from + index * step;
        const [y1, y2] = index % 2 === 0 ? [top + depth, top] : [top, top + depth];
        return (
          <View
            key={x}
            style={markStyle({ line: [x, y1, x + step, y2] }, 1, marks.stroke, colour)}
          />
        );
      })}
    </View>
  );
}

const scribbleShareOfHeight = { depth: 0.17, step: 0.13, inset: 0.22 };

/** Handwriting in small, such as on a page drawn on a card: a line of writing as a zigzag
 *  `width` by `height` points in the ink's `colour`. Screen readers skip it. */
export function Writing({
  width,
  height,
  colour,
}: {
  width: number;
  height: number;
  colour: string;
}) {
  const step = height * writingShareOfHeight.step;
  const steps = Math.max(Math.floor(width / step), 0);
  const [high, low] = [height * writingShareOfHeight.high, height * writingShareOfHeight.low];
  return (
    <View aria-hidden style={[styles.over, { width, height }]}>
      {Array.from({ length: steps }, (_, index) => {
        const x = index * step;
        const [y1, y2] = index % 2 === 0 ? [high, low] : [low, high];
        return (
          <View
            key={x}
            style={markStyle({ line: [x, y1, x + step, y2] }, 1, lines.hairline, colour)}
          />
        );
      })}
    </View>
  );
}

const writingShareOfHeight = { step: 0.47, high: 0.25, low: 0.72 };

/** Pencil shading hatched in `colour` across a box `width` by `height` points, its strokes `stroke`
 *  wide and about `apart` apart, uneven as by hand but the same for the same `seed`, and fading to
 *  `faded` short of `clear`, a box within it such as around words. Screen readers skip it. */
export function Hatching({
  width,
  height,
  apart,
  stroke,
  colour,
  faded,
  seed,
  clear,
}: {
  width: number;
  height: number;
  apart: number;
  stroke: number;
  colour: string;
  faded: string;
  seed: string;
  clear?: Box;
}) {
  const { x, y, width: clearWidth, height: clearHeight } = clear ?? {};
  const strokes = useMemo(
    () =>
      hatching(
        width,
        height,
        apart,
        seed,
        clearWidth === undefined || clearHeight === undefined
          ? undefined
          : { x: x ?? 0, y: y ?? 0, width: clearWidth, height: clearHeight },
      ),
    [width, height, apart, seed, x, y, clearWidth, clearHeight],
  );
  return (
    <View aria-hidden style={[styles.over, { width, height }]}>
      {strokes.map((each, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: hatching's strokes never change order.
          key={index}
          style={hatchStyle(each, stroke, colour, faded)}
        />
      ))}
    </View>
  );
}

function hatchStyle(
  { line: [x1, y1, x2, y2], fadeStart, fadeEnd }: Stroke,
  width: number,
  colour: string,
  faded: string,
) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const solidFrom = (100 * fadeStart) / length;
  const solidTo = 100 - (100 * fadeEnd) / length;
  const shade =
    fadeStart === 0 && fadeEnd === 0
      ? { backgroundColor: colour }
      : {
          backgroundImage: `linear-gradient(to right, ${fadeStart > 0 ? faded : colour} 0%, ${colour} ${solidFrom}%, ${colour} ${solidTo}%, ${fadeEnd > 0 ? faded : colour} 100%)`,
        };
  return {
    position: "absolute",
    left: (x1 + x2) / 2 - length / 2,
    top: (y1 + y2) / 2 - width / 2,
    width: length,
    height: width,
    ...shade,
    transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
  } as const;
}

/** Straight lines in dashes `dash` points long and as far apart, `stroke` wide in `colour`, each
 *  from `[x1, y1]` to `[x2, y2]` in a box `width` by `height` points. Screen readers skip them. */
export function DashedLines({
  width,
  height,
  lines: drawn,
  dash,
  stroke,
  colour,
}: {
  width: number;
  height: number;
  lines: readonly Line[];
  dash: number;
  stroke: number;
  colour: string;
}) {
  const dashes = drawn.flatMap(([x1, y1, x2, y2]) => {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const count = Math.ceil(length / (2 * dash));
    return Array.from({ length: count }, (_, index): Line => {
      const [from, to] = [index * 2 * dash, Math.min(length, index * 2 * dash + dash)];
      const at = (share: number) => [x1 + (x2 - x1) * share, y1 + (y2 - y1) * share] as const;
      return [...at(from / length), ...at(to / length)];
    });
  });
  return (
    <View aria-hidden style={[styles.over, { width, height }]}>
      {dashes.map((line) => (
        <View key={line.join(" ")} style={dashStyle(line, stroke, colour)} />
      ))}
    </View>
  );
}

function dashStyle([x1, y1, x2, y2]: Line, width: number, colour: string) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  return {
    position: "absolute",
    left: (x1 + x2) / 2 - length / 2,
    top: (y1 + y2) / 2 - width / 2,
    width: length,
    height: width,
    backgroundColor: colour,
    transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
  } as const;
}

/** A note's first page in small, `size` points tall: a sheet of paper with the start of its
 *  writing, a line in the Pencil's blue over two in its black. Screen readers skip it. */
export function NotePicture({ size }: { size: number }) {
  const scale = size / grid;
  const line = (width: number, colour: string) => ({
    width: width * scale,
    height: lines.stroke * scale,
    borderRadius: radii.round,
    backgroundColor: colour,
  });
  return (
    <View
      aria-hidden
      style={[
        styles.note,
        {
          width: 18 * scale,
          height: size,
          paddingHorizontal: 2.5 * scale,
          paddingVertical: 4 * scale,
          gap: 3 * scale,
        },
      ]}
    >
      <View style={line(10, colours.blue)} />
      <View style={line(8, colours.black)} />
      <View style={line(11, colours.black)} />
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    ...stuck,
    backgroundColor: colours.sticker,
    borderColor: colours.rule,
    borderWidth: lines.hairline,
  },
  centred: { alignItems: "center", justifyContent: "center" },
  over: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  lineStart: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  drawnLine: { position: "absolute", borderRadius: radii.round },
  turned: { transform: [{ rotate: "45deg" }] },
  stroke: { position: "absolute", height: lines.stroke, borderRadius: radii.round },
  upright: { transform: [{ rotate: "90deg" }] },
});
