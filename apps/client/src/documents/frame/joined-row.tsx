import { useLayoutEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { CutPaper } from "../design/cut-paper";
import { stylesFrom, useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import { followRow } from "./follow-row";
import { useFrame } from "./frame-context";
import { type PageParts, rowOf } from "./parts";
import { Pieces } from "./pieces";
import type { Step } from "./trail";

/** Joins the row that's open to the column beside, in the colour that column has `level` levels
 *  inside its space, with the line around both. It follows the row as the page scrolls or its rows
 *  change, or with a `leftWidth`, stays where it was, that wide. */
export function JoinedRow({
  parts,
  opened,
  leftWidth,
  level,
}: {
  parts: PageParts;
  opened: Step;
  leftWidth: number | null;
  level: number;
}) {
  const { library } = useFrame();
  const { colours, beside, grow, lines, radii } = useDesign();
  const styles = useStyles();
  const hueNow = library.useFacts(opened.id)?.hue;
  const hue = useRef(hueNow ?? "inbox");
  if (hueNow) hue.current = hueNow;
  const { levels, levelEdge } = colours.hues[hue.current];
  const paper = levels[level] ?? colours.paper;
  const view = useRef<HostInstance>(null);
  const { id, row: key } = opened;
  const aroundCorner = radii.card + beside.gap;
  const isLeft = leftWidth !== null;
  useLayoutEffect(() => {
    const joined = view.current && elementOf(view.current);
    if (!joined || !isLeft) return;
    parts.left = joined;
    return () => {
      if (parts.left === joined) parts.left = null;
    };
  }, [parts, isLeft]);
  useLayoutEffect(() => {
    const { scroll, words } = parts;
    const joined = view.current && elementOf(view.current);
    const page = joined?.parentElement;
    if (!page || isLeft) return;
    if (!scroll || !words) {
      joined.style.display = "none";
      return;
    }
    parts.joined = joined;
    const lie = () => {
      const { row, standsApart } = rowOf(parts, id, key) ?? {};
      const place = row && !standsApart ? placeOn(page, row) : null;
      const { bar, underBar, least } = colourKeepsFrom;
      const highest = scroll.scrollTop > grow(bar) ? grow(underBar) : aroundCorner;
      const top = Math.max(place?.top ?? 0, highest);
      const end = place ? place.top + place.height : 0;
      const bottom = Math.min(end, page.offsetHeight - aroundCorner);
      const isInSight = place !== null && bottom - top >= grow(least);
      joined.style.display = isInSight ? "" : "none";
      if (!isInSight) return;
      joined.style.height = `${bottom - top}px`;
      joined.style.top = `${top}px`;
      joined.style.left = `${place.left + 1}px`;
    };
    lie();
    const letGo = followRow({ page, words, row: () => rowOf(parts, id, key)?.row ?? null }, lie);
    scroll.addEventListener("scroll", lie, { passive: true });
    return () => {
      letGo();
      scroll.removeEventListener("scroll", lie);
      if (parts.joined === joined) parts.joined = null;
    };
  }, [parts, id, key, grow, aroundCorner, isLeft]);
  const colour = { paper, edge: levelEdge };
  return (
    <View
      ref={view}
      aria-hidden
      style={[
        styles.joined,
        isLeft ? { width: leftWidth } : { right: -(beside.gap + lines.hair) },
        { height: 0 },
      ]}
    >
      <Pieces
        paper={paper}
        edge={levelEdge}
        corner={radii.tool}
        corners={
          <>
            <Corner {...colour} side="above" />
            <Corner {...colour} side="below" />
          </>
        }
      />
    </View>
  );
}

const colourKeepsFrom = { bar: 60, underBar: 58, least: 14 };

function Corner({ paper, edge, side }: { paper: string; edge: string; side: "above" | "below" }) {
  const { beside, lines } = useDesign();
  const styles = useStyles();
  const { gap } = beside;
  const size = gap + lines.hair;
  const middle = gap + lines.hair / 2;
  const outside = {
    above: `M${size} ${size - gap}V${size}H0V${middle}A${middle} ${middle} 0 0 0 ${middle} 0V${size - gap}Z`,
    below: `M${size} ${gap}V0H0V${size - middle}A${middle} ${middle} 0 0 1 ${middle} ${size}V${gap}Z`,
  };
  return (
    <>
      <CutPaper
        size={size}
        outline={outside[side]}
        colour={paper}
        style={[styles.fill, styles[side]]}
      />
      <View
        style={[
          styles.line,
          styles[side],
          side === "above" ? styles.lineAbove : styles.lineBelow,
          { height: gap, borderColor: edge },
        ]}
      />
    </>
  );
}

type RowOnPage = { top: number; left: number; height: number };

function placeOn(page: HTMLElement, row: HTMLElement): RowOnPage | null {
  let [top, left] = [0, 0];
  let at = row;
  while (at !== page) {
    const around = at.offsetParent;
    if (!(around instanceof HTMLElement)) return null;
    const isPage = around === page;
    top += at.offsetTop - around.scrollTop + (isPage ? 0 : around.clientTop);
    left += at.offsetLeft - around.scrollLeft + (isPage ? 0 : around.clientLeft);
    at = around;
  }
  return { top, left, height: row.offsetHeight };
}

const useStyles = stylesFrom(({ beside, lines, radii }) => {
  const size = beside.gap + lines.hair;
  return {
    joined: { position: "absolute", pointerEvents: "none" },
    fill: { position: "absolute", right: 0 },
    above: { bottom: "100%" },
    below: { top: "100%" },
    line: {
      position: "absolute",
      left: 0,
      width: radii.tool - lines.hair,
      boxSizing: "content-box",
      borderRightWidth: lines.hair,
    },
    lineAbove: { borderBottomWidth: lines.hair, borderBottomRightRadius: size },
    lineBelow: { borderTopWidth: lines.hair, borderTopRightRadius: size },
  };
});
