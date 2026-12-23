import { type ReactNode, useRef } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import type { Paper } from "../writing/paper";
import { useSorted } from "./sorting-context";

/** Behind a row someone chose, or the one they're sorting. */
export function LitRow() {
  const styles = useStyles();
  return <View style={styles.lit} />;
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
