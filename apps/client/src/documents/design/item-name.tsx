import { type Ref, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import type { Pen } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Drawing } from "./drawing";
import { MarkedWords } from "./marked-words";
import { elementOf } from "./moved-view";
import { Revealed } from "./revealed";
import { lineDrawn, type Ticking, tickingTakes } from "./ticking";
import { lines, type TextKind } from "./tokens";
import { underlined } from "./typed";
import { fromCorner } from "./views";
import { Words } from "./words";

/** The name of an item, crossed out by the pen of whoever ticked it before it turns as grey as a
 *  `pale` one. Without a name it says so, or what `nameless` says. What a draft writes is
 *  `pencilled`. */
export function ItemName({
  name,
  kind,
  tickedBy,
  ticking,
  nameless = "No name",
  underline,
  tint,
  pale = false,
  pencilled = false,
  marked,
  ref,
}: {
  name: string;
  kind: Extract<TextKind, "item" | "itemTitle" | "smallHeading" | "atHour">;
  /** What it says in place of a name while there's none. */
  nameless?: string;
  /** The colour under the name of something that lives elsewhere. */
  underline?: string;
  /** The colour behind it while it's open beside. */
  tint?: string | undefined;
  pale?: boolean;
  pencilled?: boolean;
  /** The part of it someone searched for. */
  marked?: { from: number; to: number } | undefined;
  tickedBy?: Pen;
  ticking: Ticking;
  ref?: Ref<HostInstance>;
}) {
  const styles = useStyles();
  const words = useRef<HostInstance>(null);
  const rows = useLinesOf(words, name, tickedBy !== undefined);
  if (rows.length > 0) ticking.lines.current = rows.length;
  const greyAfter = tickedBy ? tickingTakes(ticking.lines.current) : 0;
  return (
    <View ref={ref} style={styles.name}>
      <Words
        ref={words}
        kind={kind}
        tone={name ? (tickedBy || pale ? "label" : pencilled ? "pencil" : "ink") : "faint"}
        style={[
          styles.words,
          { transitionDelay: `${greyAfter}ms` },
          underline !== undefined && underlined(underline),
          tint !== undefined && { backgroundColor: tint },
        ]}
      >
        <MarkedWords words={name || nameless} marked={marked} />
      </Words>
      {tickedBy
        ? rows.map((row, index) => (
            <CrossedOut
              // biome-ignore lint/suspicious/noArrayIndexKey: a line of words is only its place.
              key={index}
              row={row}
              pen={tickedBy}
              index={index}
              ticking={ticking}
            />
          ))
        : null}
    </View>
  );
}

const past = 3;
const tall = 10;

function CrossedOut({
  row,
  pen,
  index,
  ticking,
}: {
  row: Line;
  pen: Pen;
  index: number;
  ticking: Ticking;
}) {
  const { colours } = useDesign();
  const width = row.width + past * 2;
  const place = { left: row.left - past, top: row.middle - tall / 2 + 1, height: tall };
  return (
    <Revealed motion={ticking.motion} shown={lineDrawn(index)} width={width} style={place}>
      <Drawing width={width} height={tall} box={[100, 10]} stretched>
        <path
          d="M0 5 C20 3.5 34 6.6 52 4.7 S84 3.8 100 5.3"
          stroke={colours.pens[pen]}
          strokeWidth={lines.crossOut}
          vectorEffect="non-scaling-stroke"
        />
      </Drawing>
    </Revealed>
  );
}

type Line = { left: number; middle: number; width: number };

function useLinesOf(words: { current: HostInstance | null }, name: string, on: boolean): Line[] {
  const [found, setFound] = useState<Line[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another name takes other lines.
  useLayoutEffect(() => {
    if (!on || !words.current) return;
    const element = elementOf(words.current);
    const look = () => setFound((before) => unlessSame(before, unscaledLinesOf(element)));
    look();
    const sizes = new ResizeObserver(look);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [words, name, on]);
  return found;
}

function unscaledLinesOf(element: HTMLElement): Line[] {
  const box = element.getBoundingClientRect();
  const scale = box.width / element.offsetWidth || 1;
  const range = document.createRange();
  range.selectNodeContents(element);
  const lines: Line[] = [];
  for (const rect of range.getClientRects()) {
    const left = (rect.left - box.left) / scale;
    const middle = ((rect.top + rect.bottom) / 2 - box.top) / scale;
    const width = rect.width / scale;
    const line = lines.at(-1);
    if (line && Math.abs(line.middle - middle) < rect.height / scale / 2) {
      line.width = left + width - line.left;
    } else lines.push({ left, middle, width });
  }
  return lines;
}

function unlessSame(before: Line[], after: Line[]): Line[] {
  return JSON.stringify(before) === JSON.stringify(after) ? before : after;
}

const useStyles = stylesFrom(() => ({
  name: { alignSelf: "flex-start", maxWidth: "100%", ...fromCorner },
  words: { transitionProperty: "color", transitionDuration: "160ms" } as object,
}));
