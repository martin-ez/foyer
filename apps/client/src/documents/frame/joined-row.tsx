import { useLayoutEffect, useRef } from "react";
import { type HostInstance, View, type ViewStyle } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { grain } from "../design/grain";
import { elementOf } from "../design/moved-view";
import { useFrame } from "./frame-context";
import { type PageParts, rowOf } from "./parts";
import { Pieces } from "./pieces";
import type { Step } from "./trail";

/** Joins the row that's open to the column beside, in the colour that column has `level` levels
 *  inside its space, with the line around both. It follows the row as the page scrolls or its rows
 *  change. */
export function JoinedRow({
  parts,
  opened,
  level,
}: {
  parts: PageParts;
  opened: Step;
  level: number;
}) {
  const { library } = useFrame();
  const { colours, beside, grow, lines, radii } = useDesign();
  const styles = useStyles();
  const { hue } = library.useFacts(opened.id) ?? { hue: "inbox" as const };
  const { levels, levelEdge } = colours.hues[hue];
  const paper = levels[level] ?? colours.paper;
  const view = useRef<HostInstance>(null);
  const { id, row: key } = opened;
  const aroundCorner = radii.card + beside.gap;
  useLayoutEffect(() => {
    const { scroll, words } = parts;
    const joined = view.current && elementOf(view.current);
    const page = joined?.parentElement;
    if (!page) return;
    if (!scroll || !words) {
      joined.style.visibility = "hidden";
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
      joined.style.visibility = isInSight ? "" : "hidden";
      joined.style.height = isInSight ? `${bottom - top}px` : "0";
      if (!isInSight) return;
      joined.style.top = `${top}px`;
      joined.style.left = `${place.left + 1}px`;
    };
    lie();
    const sized = new ResizeObserver(lie);
    sized.observe(words);
    sized.observe(page);
    const changed = new MutationObserver(lie);
    changed.observe(words, { childList: true, subtree: true, characterData: true });
    scroll.addEventListener("scroll", lie, { passive: true });
    return () => {
      sized.disconnect();
      changed.disconnect();
      scroll.removeEventListener("scroll", lie);
      if (parts.joined === joined) parts.joined = null;
    };
  }, [parts, id, key, grow, aroundCorner]);
  const colour = { paper, edge: levelEdge };
  return (
    <View
      ref={view}
      aria-hidden
      style={[styles.joined, { right: -(beside.gap + lines.hair), height: 0 }]}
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
  const clipPath = `path("${outside[side]}")`;
  return (
    <>
      <View
        style={[
          styles.fill,
          styles[side],
          grain,
          { width: size, height: size, backgroundColor: paper, clipPath } as ViewStyle,
        ]}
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
