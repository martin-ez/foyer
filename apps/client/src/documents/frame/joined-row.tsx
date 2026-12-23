import { useLayoutEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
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
  const { colours, beside, grow, radii } = useDesign();
  const styles = useStyles();
  const { hue } = library.useFacts(opened.id) ?? { hue: "inbox" as const };
  const { levels, levelEdge } = colours.hues[hue];
  const paper = levels[level] ?? colours.paper;
  const view = useRef<HostInstance>(null);
  const { id, row: key } = opened;
  useLayoutEffect(() => {
    const { page, scroll, words } = parts;
    if (!view.current || !page || !scroll || !words) return;
    const joined = elementOf(view.current);
    parts.joined = joined;
    const lie = () => {
      const { row, standsApart } = rowOf(parts, id, key) ?? {};
      const place = row && !standsApart ? placeOn(page, row) : null;
      const { bar, atTop, underBar, atBottom, least } = showsFrom;
      const top = Math.max(place?.top ?? 0, grow(scroll.scrollTop > grow(bar) ? underBar : atTop));
      const end = place ? place.top + place.height : 0;
      const bottom = Math.min(end, page.offsetHeight - grow(atBottom));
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
  }, [parts, id, key, grow]);
  const size = grow(cornerSize);
  const line = { stroke: levelEdge, fill: "none" };
  return (
    <View
      ref={view}
      aria-hidden
      style={[styles.joined, { right: -(beside.gap + grow(overEdge)), height: 0 }]}
    >
      <Pieces
        paper={paper}
        edge={levelEdge}
        corner={radii.tool}
        corners={
          <>
            <svg
              aria-hidden
              width={size}
              height={size}
              viewBox="0 0 11 11"
              style={{ ...inCorner, ...above }}
            >
              <path d="M0 11.5V10.5A10 10 0 0 0 10 .5L11.5 0V11.5Z" fill={paper} />
              <path d="M0 10.5A10 10 0 0 0 10 .5" {...line} />
            </svg>
            <svg
              aria-hidden
              width={size}
              height={size}
              viewBox="0 0 11 11"
              style={{ ...inCorner, ...below }}
            >
              <path d="M0 -.5V.5A10 10 0 0 1 10 10.5L11.5 11V-.5Z" fill={paper} />
              <path d="M0 .5A10 10 0 0 1 10 10.5" {...line} />
            </svg>
          </>
        }
      />
    </View>
  );
}

/** Where the colour may lie on a column: under its bar, once the page has scrolled past where it
 *  shows, and above the column's foot, and the least of a row that still has it. */
const showsFrom = { bar: 60, atTop: 26, underBar: 58, atBottom: 24, least: 14 };

const cornerSize = 11;
const overEdge = 1.5;

const inCorner = { position: "absolute", right: 0, display: "block", overflow: "visible" } as const;
const above = { bottom: "100%" };
const below = { top: "100%" };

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

const useStyles = stylesFrom(() => ({
  joined: { position: "absolute", pointerEvents: "none" },
}));
