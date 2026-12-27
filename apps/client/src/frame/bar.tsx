import { type ReactNode, use, useCallback, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { PictureButton } from "../design/button";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { Grain, grain } from "../design/grain";
import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { elementOf, MovedView } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { Picture } from "../design/picture";
import { paces } from "../design/tokens";
import { clipped, fromCorner } from "../design/views";
import { WordsOnLine } from "../design/whole-words";
import { useColumn } from "./column";
import { PageTrailContext, useFrame } from "./frame-context";
import { NamesAbove } from "./names-above";
import { OfflineSign } from "./offline-sign";
import { PagePartsContext, useFading, usePart } from "./parts";
import { type Store, useStore } from "./store";

const arriving = { opacity: track(0, 1) };
const leaving = { opacity: track(1, 0) };

/** The bar along the top of a page: the menu or the way back and the names of the pages above, or on
 *  a column beside others, what closes it. Once the page's title has scrolled out of sight, which `titleGone`
 *  says, the bar shows it, and a tap on it goes back to the top. */
export function Bar({
  name,
  paint,
  titleGone,
  onTop,
  end,
}: {
  name: string;
  /** The watercolour behind the bar on a place, or null on an item's page. */
  paint: { seed: string; hue: Hue } | null;
  titleGone: Store<boolean>;
  onTop: () => void;
  /** What's at the end of the bar, such as a button of the page's own. */
  end?: ReactNode;
}) {
  const column = useColumn();
  const isBeside = column !== null && !column.isWhole;
  const parts = use(PagePartsContext);
  const { edges, grow, sizes } = useDesign();
  const fading = useFading();
  const bar = useCallback(
    (view: HostInstance | null) => {
      if (!view) return;
      parts.bar = elementOf(view);
      const fadesNoMore = fading(view);
      return () => {
        parts.bar = null;
        fadesNoMore?.();
      };
    },
    [parts, fading],
  );
  const behindBar = usePart(parts, "behindBar");
  const barEnd = usePart(parts, "barEnd");
  const height = edges.top + sizes.bar;
  const styles = useStyles();
  const gone = useStore(titleGone);
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(gone ? 1 : 0);
  const title = kept.current;
  useLayoutEffect(() => title.to(gone ? 1 : 0, paces.bar), [title, gone]);
  return (
    <View
      ref={bar}
      style={[
        styles.bar,
        { height },
        isBeside ? styles.onColumn : { paddingTop: column ? 0 : edges.top + grow(5) },
      ]}
    >
      <MovedView motion={title} look={arriving} style={StyleSheet.absoluteFill}>
        <View ref={behindBar} style={[styles.behind, grain, clipped, fromCorner]}>
          <Grain />
          {paint ? <PlacePaint {...paint} only={height - edges.paint} /> : null}
        </View>
      </MovedView>
      {isBeside ? null : <BackOrMenu />}
      <View style={styles.middle}>
        <MovedView motion={title} look={leaving} inert={gone} style={styles.names}>
          {isBeside ? null : <NamesAbove hasEnd={end !== undefined} />}
        </MovedView>
        <MovedView motion={title} look={arriving} inert={!gone} style={styles.title}>
          <Pressable
            role="button"
            aria-label={`${name}, to the top`}
            onPress={onTop}
            style={styles.toTop}
          >
            <WordsOnLine kind="barTitle" words={name} />
          </Pressable>
        </MovedView>
      </View>
      {column ? null : <OfflineSign />}
      <View ref={barEnd} style={styles.end}>
        {end}
        {column?.onClose ? (
          <PictureButton label={`Close ${name}`} onPress={column.onClose}>
            <Picture icon="close" size={20} />
          </PictureButton>
        ) : null}
      </View>
    </View>
  );
}

function BackOrMenu() {
  const { places, openMenu, library } = useFrame();
  const trail = use(PageTrailContext);
  const styles = useStyles();
  const above = trail.at(-2);
  if (!above) {
    return (
      <PictureButton label="Open the menu" onPress={openMenu}>
        <Picture icon="menu" />
      </PictureButton>
    );
  }
  const { name = "" } = library.factsOf(above.id, trail.at(-1)?.id) ?? {};
  return (
    <PictureButton label={`Back to ${name}`} onPress={() => places.back()} style={styles.back}>
      <Picture icon="back" size={20} line="strong" />
    </PictureButton>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, sizes, spacing }) => ({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.beside,
  },
  onColumn: { paddingLeft: spacing.page + spacing.close + 2, paddingRight: spacing.close + 2 },
  behind: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colours.paper,
    borderBottomWidth: lines.hair,
    borderBottomColor: colours.rule,
  },
  end: { flexDirection: "row", alignItems: "center" },
  back: { minWidth: grow(40) },
  middle: { flex: 1, height: sizes.touch, justifyContent: "center" },
  names: { ...StyleSheet.absoluteFill, justifyContent: "center" },
  title: { ...StyleSheet.absoluteFill, paddingRight: spacing.mark },
  toTop: { flex: 1, justifyContent: "center" },
}));
