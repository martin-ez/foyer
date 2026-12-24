import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Grain, grain } from "../design/grain";
import { fromCorner, hardlyRounded } from "../design/views";

/** A piece of paper with a line around it, made of its middle, its start and its end, so that a move
 *  can make it wider or narrower without stretching its corners. One that `isJoined` has no line at
 *  its end, where `corners` draw it as they turn into what it's joined to. */
export function Pieces({
  paper,
  edge,
  corner,
  corners,
}: {
  paper: string;
  edge: string;
  corner: number;
  corners?: ReactNode;
}) {
  const { lines } = useDesign();
  const styles = useStyles();
  const colour = { backgroundColor: paper, borderColor: edge };
  const over = corner - 1;
  const isJoined = corners !== undefined;
  const atStart = { borderTopLeftRadius: corner, borderBottomLeftRadius: corner };
  const atEnd = { borderTopRightRadius: corner, borderBottomRightRadius: corner };
  return (
    <>
      <View
        style={[
          styles.piece,
          grain,
          fromCorner,
          hardlyRounded,
          colour,
          { left: over, right: over },
        ]}
      >
        <Grain />
      </View>
      <View
        style={[
          styles.piece,
          grain,
          colour,
          { left: 0, width: corner, borderLeftWidth: lines.hair },
          atStart,
        ]}
      >
        <Grain corners={atStart} />
      </View>
      <View
        style={[
          styles.piece,
          grain,
          colour,
          { right: 0, width: corner },
          isJoined ? { borderColor: paper } : [{ borderRightWidth: lines.hair }, atEnd],
        ]}
      >
        <Grain {...(isJoined ? {} : { corners: atEnd })} />
        {corners}
      </View>
    </>
  );
}

/** The three pieces in `element`, how wide all of them are, and what's between the outer two. */
export type PiecesIn = {
  middle: HTMLElement;
  start: HTMLElement;
  end: HTMLElement;
  width: number;
  between: number;
};

/** The pieces in `element`, or null when it's hidden or has none. */
export function piecesIn(element: HTMLElement | null | undefined): PiecesIn | null {
  if (!element || element.offsetHeight === 0) return null;
  const [middle, start, end] = element.children;
  if (!(middle instanceof HTMLElement)) return null;
  if (!(start instanceof HTMLElement) || !(end instanceof HTMLElement)) return null;
  return { middle, start, end, width: element.offsetWidth, between: middle.offsetWidth };
}

const useStyles = stylesFrom(({ lines }) => ({
  piece: {
    ...StyleSheet.absoluteFill,
    left: "auto",
    right: "auto",
    borderTopWidth: lines.hair,
    borderBottomWidth: lines.hair,
  },
}));
