import type { Ref } from "react";
import { type HostInstance, View } from "react-native";
import type { Pen } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Drawing, Path } from "./drawing";
import { type Line, useLinesOf } from "./lines-of";
import { MarkedWords } from "./marked-words";
import { Revealed } from "./revealed";
import { lineDrawn, type Ticking, tickingTakes } from "./ticking";
import { lines, type TextKind } from "./tokens";
import { useTurnsGrey } from "./turns-grey";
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
  isOver = false,
  pencilled = false,
  marked,
  most,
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
  /** Whether it's paler still, as what's over is. */
  isOver?: boolean;
  pencilled?: boolean;
  /** The part of it someone searched for. */
  marked?: { from: number; to: number } | undefined;
  /** The most lines it takes. */
  most?: number | undefined;
  tickedBy?: Pen;
  ticking: Ticking;
  ref?: Ref<HostInstance>;
}) {
  const styles = useStyles();
  const { lines: rows, words } = useLinesOf(name, tickedBy !== undefined);
  if (rows.length > 0) ticking.lines.current = rows.length;
  const greyAfter = tickedBy ? tickingTakes(ticking.lines.current) : 0;
  const { isGrey, turns } = useTurnsGrey(tickedBy !== undefined || pale || isOver, greyAfter);
  const grey = isOver && !tickedBy ? "past" : "label";
  return (
    <View ref={ref} style={styles.name}>
      <Words
        {...words}
        kind={kind}
        numberOfLines={most}
        tone={name ? (isGrey ? grey : pencilled ? "pencil" : "ink") : "faint"}
        style={[
          turns,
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
        <Path
          d="M0 5 C20 3.5 34 6.6 52 4.7 S84 3.8 100 5.3"
          stroke={colours.pens[pen]}
          strokeWidth={lines.crossOut}
          vectorEffect="non-scaling-stroke"
        />
      </Drawing>
    </Revealed>
  );
}

const useStyles = stylesFrom(() => ({
  name: { alignSelf: "flex-start", maxWidth: "100%", ...fromCorner },
}));
