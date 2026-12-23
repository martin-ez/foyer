import { useLayoutEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import type { PageParts } from "../frame/parts";
import { useStore } from "../frame/store";
import { useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import type { Paper } from "../writing/paper";
import { useHolding } from "./holding-context";

/** Shows on a page where the rows someone holds, or the files they drag over it, would land: a line between two rows, and a tint on
 *  the item they'd go inside. It follows the finger without drawing the page again. */
export function LandingMark({ paper, parts }: { paper: Paper; parts: PageParts }) {
  const { held, dropping } = useHolding();
  const isHeld = useStore(held)?.paper === paper;
  const isDropping = useStore(dropping) === paper;
  return isHeld || isDropping ? <Mark paper={paper} parts={parts} /> : null;
}

function Mark({ paper, parts }: { paper: Paper; parts: PageParts }) {
  const { over } = useHolding();
  const { colours, grow, spacing } = useDesign();
  const hue = useView((view) => hueOf(view, view.item(paper.id)?.spaceId ?? ""));
  const colour = colours.hues[hue].mark;
  const styles = useStyles();
  const line = useRef<HostInstance>(null);
  const tint = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const show = () => {
      if (!line.current || !tint.current) return;
      const [mark, wash] = [elementOf(line.current), elementOf(tint.current)];
      const now = over.get();
      const place = now && "place" in now ? now.place : null;
      mark.style.opacity = place ? "1" : "0";
      const into = place?.isInside ? parts.rows.get(place.parentId)?.row : null;
      wash.style.opacity = into ? "1" : "0";
      const list = mark.offsetParent;
      if (!place || !list) return;
      const top = list.getBoundingClientRect().top + (parts.scroll?.scrollTop ?? 0);
      mark.style.transform = `translateY(${place.y - top}px)`;
      mark.style.left = `${spacing.page + (place.isInside ? grow(insideBy) : 0)}px`;
      if (!into) return;
      wash.style.transform = `translateY(${into.offsetTop}px)`;
      wash.style.height = `${into.offsetHeight}px`;
    };
    show();
    return over.follow(show);
  }, [over, parts, grow, spacing]);
  return (
    <>
      <View ref={tint} style={styles.tint} />
      <View ref={line} style={[styles.line, { backgroundColor: colour }]}>
        <View style={[styles.dot, { borderColor: colour }]} />
      </View>
    </>
  );
}

const insideBy = 34;

const useStyles = stylesFrom(({ colours, grow, lines, spacing }) => ({
  tint: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    backgroundColor: colours.choices,
    opacity: 0,
    pointerEvents: "none",
  },
  line: {
    position: "absolute",
    right: spacing.page,
    top: grow(-1.5),
    height: lines.landing,
    borderRadius: lines.landing,
    opacity: 0,
    pointerEvents: "none",
  },
  dot: {
    position: "absolute",
    left: grow(-5),
    top: grow(-4),
    width: grow(11),
    height: grow(11),
    borderRadius: grow(11),
    borderWidth: lines.landing,
    backgroundColor: colours.paper,
  },
}));
