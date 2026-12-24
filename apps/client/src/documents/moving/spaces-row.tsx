import type { ReactNode, Ref } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import type { ItemIcon } from "../design/item-icons";
import { SpaceMark } from "../design/marks";
import { useMotionTo } from "../design/motion";
import { track } from "../design/moved-look";
import { elementOf, MovedView } from "../design/moved-view";
import { paces } from "../design/tokens";
import { Words } from "../design/words";
import { useRead, useView } from "../household/household-context";
import { hueOf, iconOfSpace, spaceName } from "../household/item-facts";
import type { HouseholdView } from "../household/view";
import type { Paper, SendingPlace } from "../writing/paper";
import { Bar } from "./along-bottom";
import { useHolding } from "./holding-context";

const inARow = 5;

/** The household's spaces along the bottom, the Inbox first, for what someone holds
 *  or chose to go to, or in their place, those the page has of its own, such as the kinds of the
 *  Budget. The one under a held row turns dark. */
export function SpacesRow({ paper, onChoose }: { paper: Paper; onChoose: (id: string) => void }) {
  const { views } = useHolding();
  const own = paper.rules?.places;
  const tiles = useView((view) => own ?? spacesOf(view));
  const hue = useView((view) => hueOf(view, view.item(paper.id)?.spaceId ?? ""));
  return (
    <Bar
      ref={(view) => {
        views.spaces = view && elementOf(view);
      }}
      role="group"
      label={own ? "Move to a kind" : "Move to a space"}
      hue={hue}
    >
      <SpaceTiles>
        {tiles.map((place) => (
          <Tile key={place.id} {...place} onPress={() => onChoose(place.id)} />
        ))}
      </SpaceTiles>
    </Bar>
  );
}

function spacesOf(view: HouseholdView): SendingPlace[] {
  return [...(view.inbox ? [view.inbox] : []), ...view.spaces].map(({ id }) =>
    placeOfSpace(view, id),
  );
}

/** A space as a place to send something to. */
export function placeOfSpace(view: HouseholdView, id: string): SendingPlace {
  const name = spaceName(view, id) || "No name";
  return { id, name, hue: hueOf(view, id), icon: iconOfSpace(view, id) };
}

function Tile({ id, name, hue, icon = null, onPress }: SendingPlace & { onPress: () => void }) {
  const { views, over } = useHolding();
  const isUnder = useRead(over, (now) => now !== null && "spaceId" in now && now.spaceId === id);
  return (
    <SpaceTile
      ref={(view) => {
        if (view) views.tiles.set(id, elementOf(view));
        else views.tiles.delete(id);
      }}
      name={name}
      hue={hue}
      icon={icon}
      isUnder={isUnder}
      onPress={onPress}
    />
  );
}

/** Places to send something to, a few in a row. */
export function SpaceTiles({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.spaces}>{children}</View>;
}

/** A place to send something to, which turns dark while something held is over it. */
export function SpaceTile({
  name,
  hue,
  icon = null,
  isUnder = false,
  says = name,
  onPress,
  ref,
}: {
  name: string;
  hue: Hue;
  icon?: ItemIcon | null;
  isUnder?: boolean;
  /** What screen readers say in place of its name. */
  says?: string;
  onPress: () => void;
  ref?: Ref<HostInstance>;
}) {
  const styles = useStyles();
  return (
    <Pressable ref={ref} role="button" aria-label={says} onPress={onPress} style={styles.tile}>
      <Lit on={isUnder}>
        <SpaceMark icon={icon} hue={hue} size="large" />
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
    <MovedView
      motion={useMotionTo(on ? 1 : 0, paces.small)}
      look={grows}
      style={[styles.inTile, on && styles.lit]}
    >
      {children}
    </MovedView>
  );
}

const grows = { scale: track(1, 1.06) };

const useStyles = stylesFrom(({ colours, grow, radii, sizes }) => ({
  spaces: { flexDirection: "row", flexWrap: "wrap" },
  tile: { width: `${100 / inARow}%`, height: sizes.spaceTile },
  inTile: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: grow(7),
    paddingHorizontal: grow(4),
    borderRadius: radii.message,
  },
  lit: { backgroundColor: colours.ink },
  name: { maxWidth: "100%" },
}));
