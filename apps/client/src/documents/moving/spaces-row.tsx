import { type ReactNode, type Ref, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { SpaceTab } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import { Words } from "../design/words";
import { useCovers } from "../frame/covered";
import { useRead, useView } from "../household/household-context";
import { hueOf, spaceName } from "../household/item-facts";
import { useHolding } from "./holding-context";

const inARow = 5;

/** The household's spaces along the bottom of the screen, the Inbox first, for what someone holds
 *  or chose to go to. The one under a held row turns dark. */
export function SpacesRow({
  pageId,
  onChoose,
}: {
  pageId: string;
  onChoose: (id: string) => void;
}) {
  const { views } = useHolding();
  const { colours } = useDesign();
  const styles = useStyles();
  const place = useRef<HostInstance>(null);
  useCovers(place);
  const spaces = useView((view) =>
    [...(view.inbox ? [view.inbox] : []), ...view.spaces].map(({ id }) => id),
  );
  const hue = useView((view) => hueOf(view, view.item(pageId)?.spaceId ?? ""));
  return (
    <View
      ref={(view) => {
        place.current = view;
        views.spaces = view && elementOf(view);
      }}
      role="group"
      aria-label="Move to a space"
      style={[
        styles.place,
        { backgroundColor: colours.hues[hue].panel, borderColor: colours.hues[hue].panelEdge },
      ]}
    >
      <SpaceTiles>
        {spaces.map((id) => (
          <Tile key={id} spaceId={id} onPress={() => onChoose(id)} />
        ))}
      </SpaceTiles>
    </View>
  );
}

function Tile({ spaceId, onPress }: { spaceId: string; onPress: () => void }) {
  const { views, over } = useHolding();
  const isUnder = useRead(
    over,
    (now) => now !== null && "spaceId" in now && now.spaceId === spaceId,
  );
  return (
    <SpaceTile
      ref={(view) => {
        if (view) views.tiles.set(spaceId, elementOf(view));
        else views.tiles.delete(spaceId);
      }}
      spaceId={spaceId}
      isUnder={isUnder}
      onPress={onPress}
    />
  );
}

/** Spaces to send something to, a few in a row. */
export function SpaceTiles({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.spaces}>{children}</View>;
}

/** A space to send something to, which turns dark while something held `isUnder` a finger over
 *  it. */
export function SpaceTile({
  spaceId,
  isUnder = false,
  says = (name) => name,
  onPress,
  ref,
}: {
  spaceId: string;
  isUnder?: boolean;
  /** What screen readers say of the space with this name. */
  says?: (name: string) => string;
  onPress: () => void;
  ref?: Ref<HostInstance>;
}) {
  const styles = useStyles();
  const { name, hue } = useView((view) => ({
    name: spaceName(view, spaceId) || "No name",
    hue: hueOf(view, spaceId),
  }));
  return (
    <Pressable
      ref={ref}
      role="button"
      aria-label={says(name)}
      onPress={onPress}
      style={styles.tile}
    >
      <Lit on={isUnder}>
        <SpaceTab hue={hue} size="large" />
        <Words
          kind="underMark"
          tone={isUnder ? "onInk" : "ink"}
          numberOfLines={1}
          style={styles.name}
        >
          {name}
        </Words>
      </Lit>
    </Pressable>
  );
}

function Lit({ on, children }: { on: boolean; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={[styles.inTile, movesAreInstant() && styles.atOnce, on && styles.lit]}>
      {children}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, edges, grow, lines, radii, sizes, spacing }) => ({
  place: {
    borderTopWidth: lines.hair,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingTop: grow(8),
    paddingHorizontal: grow(8),
    paddingBottom: edges.bottom + spacing.close,
  },
  spaces: {
    flexDirection: "row",
    flexWrap: "wrap",
    width: "100%",
    maxWidth: grow(520),
    alignSelf: "center",
  },
  tile: { width: `${100 / inARow}%`, height: sizes.spaceTile },
  inTile: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: grow(7),
    paddingHorizontal: grow(4),
    borderRadius: radii.message,
    transitionProperty: "transform",
    transitionDuration: `${paces.small.duration}ms`,
  } as object,
  atOnce: { transitionDuration: "0ms" } as object,
  lit: { backgroundColor: colours.ink, transform: [{ scale: 1.06 }] },
  name: { maxWidth: "100%" },
}));
