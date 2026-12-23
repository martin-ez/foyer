import { type ReactNode, use, useLayoutEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { PictureButton } from "../design/button";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { grain } from "../design/grain";
import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { elementOf, MovedView } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { Picture } from "../design/picture";
import { paces } from "../design/tokens";
import { clipped } from "../design/views";
import { Words } from "../design/words";
import { PageTrailContext, useFrame } from "./frame-context";
import { NamesAbove } from "./names-above";
import { OfflineSign } from "./offline-sign";
import { PagePartsContext } from "./parts";
import { type Store, useStore } from "./store";

const arriving = { opacity: track(0, 1) };
const leaving = { opacity: track(1, 0) };

/** The bar along the top of a page: the menu on a place, or the way back and the names of the pages
 *  above. Once the page's title has scrolled out of sight, which `titleGone` says, the bar shows it
 *  instead of the names, over the page's own paint, and a tap on it goes back to the top. */
export function Bar({
  name,
  paint,
  titleGone,
  onTop,
  buttons,
}: {
  name: string;
  /** The watercolour behind the bar on a place, or null on an item's page. */
  paint: { seed: string; hue: Hue } | null;
  titleGone: Store<boolean>;
  onTop: () => void;
  /** The page's own, at the end of the bar, such as those that turn a month. */
  buttons?: ReactNode;
}) {
  const { places, openMenu, library } = useFrame();
  const trail = use(PageTrailContext);
  const parts = use(PagePartsContext);
  const { edges, grow, sizes } = useDesign();
  const styles = useStyles();
  const gone = useStore(titleGone);
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(gone ? 1 : 0);
  const title = kept.current;
  useLayoutEffect(() => title.to(gone ? 1 : 0, paces.bar), [title, gone]);
  const above = trail.at(-2);
  return (
    <View
      ref={(view) => {
        parts.bar = view && elementOf(view);
      }}
      style={[styles.bar, { paddingTop: edges.top + grow(5), height: edges.top + sizes.bar }]}
    >
      <MovedView motion={title} look={arriving} style={[styles.behind, grain, clipped]}>
        {paint ? <PlacePaint {...paint} /> : null}
      </MovedView>
      {above ? (
        <PictureButton
          label={`Back to ${nameOf(above.id)}`}
          onPress={() => places.back()}
          style={styles.back}
        >
          <Picture icon="back" size={20} line="strong" />
        </PictureButton>
      ) : (
        <PictureButton label="Open the menu" onPress={openMenu}>
          <Picture icon="menu" />
        </PictureButton>
      )}
      <View style={styles.middle}>
        <MovedView motion={title} look={leaving} inert={gone} style={styles.names}>
          <NamesAbove />
        </MovedView>
        <MovedView motion={title} look={arriving} inert={!gone} style={styles.title}>
          <Pressable
            role="button"
            aria-label={`${name}, to the top`}
            onPress={onTop}
            style={styles.toTop}
          >
            <Words kind="barTitle" numberOfLines={1}>
              {name}
            </Words>
          </Pressable>
        </MovedView>
      </View>
      <OfflineSign />
      {buttons}
    </View>
  );

  function nameOf(id: string): string {
    return library.factsOf(id, trail.at(-1)?.id)?.name ?? "";
  }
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
  behind: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colours.paper,
    borderBottomWidth: lines.hair,
    borderBottomColor: colours.rule,
  },
  back: { minWidth: grow(40) },
  middle: { flex: 1, height: sizes.touch, justifyContent: "center" },
  names: { ...StyleSheet.absoluteFill, justifyContent: "center" },
  title: { ...StyleSheet.absoluteFill, paddingRight: spacing.mark },
  toTop: { flex: 1, justifyContent: "center" },
}));
