import { StyleSheet, View } from "react-native";
import { lines, radii } from "./tokens";

/** What a picture shows: a plus to add, a cross to close on a round button and a larger one to
 *  close on its own, the chevron beside a view's title, the arrows back and on, the dots of a
 *  menu, a day, a week and a month for the Calendar's switch, and corners pointing out, to give a
 *  page the whole width, and in, to bring the list back beside it. */
export type PictureName =
  | "add"
  | "close"
  | "cross"
  | "down"
  | "previous"
  | "next"
  | "more"
  | "day"
  | "week"
  | "month"
  | "outward"
  | "inward";

type Mark =
  | { line: readonly [x1: number, y1: number, x2: number, y2: number] }
  | { box: readonly [x: number, y: number, width: number, height: number, corner: number] }
  | { dot: readonly [x: number, y: number, radius: number] };

const grid = 24;
const marks = { stroke: 2, outline: 1.6 };

const drawings: Record<Exclude<PictureName, "add" | "close">, { stroke: number; marks: Mark[] }> = {
  cross: {
    stroke: marks.stroke,
    marks: [{ line: [6, 6, 18, 18] }, { line: [18, 6, 6, 18] }],
  },
  down: {
    stroke: marks.stroke,
    marks: [{ line: [6, 9, 12, 15] }, { line: [12, 15, 18, 9] }],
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

function markStyle(mark: Mark, scale: number, width: number, colour: string) {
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

const styles = StyleSheet.create({
  centred: { alignItems: "center", justifyContent: "center" },
  turned: { transform: [{ rotate: "45deg" }] },
  stroke: { position: "absolute", height: lines.stroke, borderRadius: radii.round },
  upright: { transform: [{ rotate: "90deg" }] },
});
