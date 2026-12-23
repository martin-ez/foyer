import { type ReactNode, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import type { Icon } from "../design/icons";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
import { useCovers } from "../frame/covered";

/** What can be done with rows of a page, along the bottom of the screen in the colour of the page's
 *  space, under what it `says` of them and what ends it. */
export function BottomBar({
  label,
  hue,
  says,
  onDone,
  children,
}: {
  label: string;
  hue: Hue;
  says: string;
  onDone: () => void;
  children: ReactNode;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const place = useRef<HostInstance>(null);
  useCovers(place);
  const { panel, panelEdge } = colours.hues[hue];
  return (
    <View
      ref={place}
      role="toolbar"
      aria-label={label}
      style={[styles.place, { backgroundColor: panel, borderColor: panelEdge }]}
    >
      <View style={styles.inside}>
        <View style={styles.top}>
          <Words kind="chosenCount" role="status">
            {says}
          </Words>
          <Pressable role="button" onPress={onDone} style={styles.done}>
            <Words kind="button">Done</Words>
          </Pressable>
        </View>
        {children}
      </View>
    </View>
  );
}

/** One of the things a bar offers to do, by its picture and its name. What can't be done is pale. */
export function BarAction({
  name,
  icon,
  can = true,
  isOpen,
  onPress,
  children,
}: {
  name: string;
  icon?: Icon;
  can?: boolean;
  /** Whether what it opens shows, when it opens something. */
  isOpen?: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      disabled={!can}
      aria-expanded={isOpen}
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
