import { type ReactNode, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import type { Icon } from "../design/icons";
import { SpaceTab } from "../design/marks";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
import { useCovers } from "../frame/covered";
import { useView } from "../household/household-context";
import { hueOf } from "../household/item-facts";
import type { Chosen } from "./holding";
import { useHolding } from "./holding-context";

/** What can be done with the rows someone chose, along the bottom of the screen. What can't be done
 *  is pale. */
export function SelectionBar({ chosen }: { chosen: Chosen }) {
  const holding = useHolding();
  const { colours } = useDesign();
  const styles = useStyles();
  const place = useRef<HostInstance>(null);
  useCovers(place);
  const { ids, paper } = chosen;
  const can = useView(() => holding.can);
  const hue = useView((view) => hueOf(view, view.item(paper.id)?.spaceId ?? ""));
  return (
    <View
      ref={place}
      role="toolbar"
      aria-label="Chosen lines"
      style={[
        styles.place,
        { backgroundColor: colours.hues[hue].panel, borderColor: colours.hues[hue].panelEdge },
      ]}
    >
      <View style={styles.inside}>
        <View style={styles.top}>
          <Words kind="chosenCount" role="status">{`${ids.length} selected`}</Words>
          <Pressable role="button" onPress={() => holding.stop()} style={styles.done}>
            <Words kind="button">Done</Words>
          </Pressable>
        </View>
        <View style={styles.actions}>
          <Action name="Up" icon="up" can={can.up} onPress={() => holding.step("up")} />
          <Action name="Down" icon="down" can={can.down} onPress={() => holding.step("down")} />
          {can.out ? (
            <Action name="Out" icon="takeOut" can onPress={() => holding.takeOut()} />
          ) : (
            <Action
              name="Inside"
              icon="putInside"
              can={can.inside}
              onPress={() => holding.putInside()}
            />
          )}
          <Action name="Move to" can={can.send} onPress={() => holding.sending.set(true)}>
            <SpaceTab hue="inbox" size="tall" />
          </Action>
          <Action name="Delete" icon="delete" can onPress={() => holding.delete()} />
        </View>
      </View>
    </View>
  );
}

function Action({
  name,
  icon,
  can,
  onPress,
  children,
}: {
  name: string;
  icon?: Icon;
  can: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      disabled={!can}
      onPress={onPress}
      style={[styles.action, !can && styles.pale]}
    >
      {icon ? <Picture icon={icon} size={20} line="strong" /> : children}
      <Words kind="underMark" numberOfLines={1}>
        {name}
      </Words>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ edges, grow, lines, radii, sizes, spacing }) => ({
  place: {
    borderTopWidth: lines.hair,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingTop: grow(4),
    paddingHorizontal: grow(8),
    paddingBottom: edges.bottom + spacing.close,
  },
  inside: { width: "100%", maxWidth: grow(520), alignSelf: "center" },
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: sizes.touch,
    paddingLeft: spacing.mark,
  },
  done: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.mark },
  actions: { flexDirection: "row" },
  action: {
    flex: 1,
    minWidth: 0,
    height: sizes.tile,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.close,
    borderRadius: radii.tool,
  },
  pale: { opacity: 0.35 },
}));
