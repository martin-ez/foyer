import { type ReactNode, useRef } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { useMotionTo } from "../design/motion";
import { track } from "../design/moved-look";
import { MovedView } from "../design/moved-view";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import { foundLine } from "../household/found-line";
import { useRead } from "../household/household-context";
import type { Paper } from "../writing/paper";
import { useSorted } from "./sorting-context";

/** Behind a row someone chose, or the one they're sorting. */
export function LitRow() {
  const styles = useStyles();
  return <View style={styles.lit} />;
}

/** Behind the line of a page that search opened it at, until it fades. */
export function FoundTint({ paper, id }: { paper: Paper; id: string }) {
  const isFound = useRead(foundLine, (at) => at?.pageId === paper.id && at.lineId === id);
  const wasFound = useRef(false);
  wasFound.current ||= isFound;
  return wasFound.current ? <Fades shown={isFound} /> : null;
}

function Fades({ shown }: { shown: boolean }) {
  const styles = useStyles();
  return (
    <MovedView motion={useMotionTo(shown ? 1 : 0, paces.small)} look={shows} style={styles.lit} />
  );
}

/** A row that isn't one of a page's document, lit while someone sorts it and faded while they sort
 *  another. */
export function SortedRow({
  paper,
  id,
  children,
}: {
  paper: Paper;
  id: string;
  children: ReactNode;
}) {
  const sorted = useSorted(paper, id);
  const fading = useFadingStyle(sorted === "faded");
  return (
    <View style={fading}>
      {sorted === "lit" ? <LitRow /> : null}
      {children}
    </View>
  );
}

/** Fades a row while someone sorts another, and only then lets it take a moment. */
export function useFadingStyle(faded: boolean) {
  const styles = useStyles();
  const fades = useRef(false);
  fades.current ||= faded;
  return [fades.current && !movesAreInstant() && styles.fades, faded && styles.faded];
}

const shows = { opacity: track(0, 1) };

const useStyles = stylesFrom(({ colours, grow, lines, radii }) => ({
  lit: {
    position: "absolute",
    top: lines.hair,
    bottom: lines.hair,
    left: grow(8),
    right: grow(8),
    borderRadius: radii.tool,
    backgroundColor: colours.selected,
  },
  fades: {
    transitionProperty: "opacity",
    transitionDuration: `${paces.small.duration}ms`,
  } as object,
  faded: { opacity: 0.38 },
}));
