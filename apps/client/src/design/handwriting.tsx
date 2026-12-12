import { useMemo } from "react";
import { type Animated, View } from "react-native";
import { DrawnLines } from "./pictures";
import { type Line, type PenPoint, strokeSpans, strokeThrough } from "./strokes";
import { handwriting } from "./tokens";

/** What Foyer can write by hand. */
export type Written = keyof typeof writings;

/** `words` written by hand in `colour`, with a line under them, as a pen writes them: stroke after
 *  stroke as `drawn` goes from 0, nothing, to 1, all of them. Screen readers skip it, so what holds
 *  it says what it reads. */
export function HandWriting({
  words,
  colour,
  drawn,
}: {
  words: Written;
  colour: string;
  drawn: Animated.Value;
}) {
  const { strokes, underline, width, height, share } = writtenLines(words);
  const [wordsDrawn, underlineDrawn] = useMemo(
    () => [
      drawn.interpolate({ inputRange: [0, share], outputRange: [0, 1], extrapolate: "clamp" }),
      drawn.interpolate({ inputRange: [share, 1], outputRange: [0, 1], extrapolate: "clamp" }),
    ],
    [drawn, share],
  );
  return (
    <View aria-hidden style={{ width, height }}>
      <DrawnLines lines={strokes} width={handwriting.pen} colour={colour} drawn={wordsDrawn} />
      <DrawnLines
        lines={underline}
        width={handwriting.underline}
        colour={colour}
        drawn={underlineDrawn}
      />
    </View>
  );
}

function writtenLines(words: Written): {
  strokes: Line[];
  underline: Line[];
  width: number;
  height: number;
  share: number;
} {
  const known = drawnWritings.get(words);
  if (known) return known;
  const writing = writings[words];
  const scale = handwriting.letters / smallLettersOnGrid;
  const inset = handwriting.pen / 2;
  const placed = (points: readonly PenPoint[]) =>
    strokeThrough(
      points.map(([x, y]) => [inset + x * scale, inset + y * scale] as const),
      pointsFromCurve,
    );
  const strokes = Object.values(writing.strokes).flatMap(placed);
  const underline = placed(writing.underline);
  const all = [...Object.values(writing.strokes), writing.underline].flat();
  const length = (lines: Line[]) => strokeSpans(lines).reduce((sum, span) => sum + span.length, 0);
  const wordsLength = length(strokes);
  const drawn = {
    strokes,
    underline,
    width: Math.max(...all.map(([x]) => x)) * scale + inset * 2,
    height: Math.max(...all.map(([, y]) => y)) * scale + inset * 2,
    share: wordsLength / (wordsLength + length(underline)),
  };
  drawnWritings.set(words, drawn);
  return drawn;
}

const drawnWritings = new Map<Written, ReturnType<typeof writtenLines>>();

const smallLettersOnGrid = 10;

const pointsFromCurve = 0.15;

// biome-ignore format: a point per pair of numbers reads as the pen's path.
const writings = {
  "all done today": {
    strokes: {
      all: [
        [9.7, 12.5], [7.4, 11], [4, 12.4], [1.6, 16.4], [2.3, 20.1], [4.8, 20.8], [8, 18],
        [10.3, 11.4], [9.4, 16.5], [9.5, 20], [11.2, 20.7], [13.8, 18.5], [17.9, 11], [21, 4],
        [21.2, 0.7], [19.9, 0.1], [18.3, 1.4], [17.1, 7.1], [16.3, 16], [16.9, 20.2], [19.1, 20.5],
        [21.4, 18], [25.5, 10.2], [28.4, 3.6], [28.7, 0.6], [27.3, 0.1], [25.7, 1.5], [24.6, 7.1],
        [23.8, 16], [24.4, 20.2], [26.6, 20.5], [28.9, 18.5],
      ],
      done: [
        [43.7, 12.5], [41.4, 11], [38, 12.4], [35.6, 16.4], [36.3, 20.1], [38.8, 20.8], [42, 18],
        [44.6, 11], [46.1, 4.8], [47.1, 0.1], [45.8, 6.3], [44.2, 15], [44.1, 20], [45.8, 20.7],
        [48.4, 18.5], [53.9, 11], [51.4, 12.2], [49.7, 16], [50.1, 20], [52.8, 21], [55.4, 18.5],
        [56.3, 14], [55, 11], [53.5, 11.6], [56, 12.2], [58.8, 11.8], [60.3, 11.4], [59, 20.7],
        [60.4, 15], [62.8, 11.4], [64.8, 11.6], [65.1, 15], [64.6, 19.5], [65.8, 20.8], [68.3, 19],
        [71.1, 16.5], [73.5, 14], [73.5, 11.4], [72.2, 11], [70.3, 13], [69.4, 17], [70.1, 20.2],
        [72.5, 20.8], [75.3, 18.5],
      ],
      today: [
        [81.4, 18], [84.9, 11], [87.2, 5.5], [86, 11], [84.8, 18], [85.3, 20.4], [87.3, 20.6],
        [89.9, 18], [94.9, 11], [92.9, 12], [91.3, 16], [91.6, 20], [93.8, 21], [96.2, 18.5],
        [97.1, 14], [96, 11], [94.7, 11.7], [97, 12.2], [98.8, 12], [106.2, 12.4], [104.2, 11],
        [101.8, 12.6], [100.2, 16.5], [100.7, 20.1], [103, 20.8], [105.8, 18], [108, 11],
        [109.5, 4.8], [110.5, 0.1], [109.2, 6.3], [107.6, 15], [107.5, 20], [109.2, 20.7],
        [111.8, 18.5], [119.2, 12.4], [117, 11], [114.4, 12.4], [112.8, 16.4], [113.3, 20.1],
        [115.6, 20.8], [118.4, 18], [120.8, 11.2], [119.8, 16.5], [119.9, 20], [121.6, 20.7],
        [124.2, 18], [127.4, 11.2], [126.4, 17], [126.9, 20.4], [129.1, 20.6], [131.4, 18],
        [133.4, 11.2], [131.9, 19], [130.2, 26.5], [128.1, 31.6], [126.5, 32], [126, 30.2],
        [128, 26.5], [131.6, 23.8], [134.9, 21.5],
      ],
      todaysTCrossed: [
        [83.9, 8.7], [90.3, 8.2],
      ],
    },
    underline: [[0, 29.5], [41.2, 27.5], [81.4, 31.5], [137.9, 28.5]],
  },
} as const satisfies Record<
  string,
  { strokes: Record<string, readonly PenPoint[]>; underline: readonly PenPoint[] }
>;
