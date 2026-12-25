import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import type { Icon } from "../design/icons";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
import { Bar } from "./along-bottom";

/** What can be done with rows of a page, along the bottom in the colour of the page's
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
  const styles = useStyles();
  return (
    <Bar role="toolbar" label={label} hue={hue}>
      <View style={styles.top}>
        <Words kind="chosenCount" role="status">
          {says}
        </Words>
        <Pressable role="button" onPress={onDone} style={styles.done}>
          <Words kind="button">Done</Words>
        </Pressable>
      </View>
      {children}
    </Bar>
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

const useStyles = stylesFrom(({ radii, sizes, spacing }) => ({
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
