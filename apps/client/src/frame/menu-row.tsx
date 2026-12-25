import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import type { Icon } from "../design/icons";
import { Picture } from "../design/picture";
import type { lines } from "../design/tokens";
import { Words } from "../design/words";
import { OnSpot, useDropSpot } from "./drop-spots";

/** The picture in front of a row of the menu. */
export function MenuPicture({
  icon,
  size = 21,
  line = "menuIcon",
  tone = "ink",
}: {
  icon: Icon;
  size?: number;
  line?: keyof typeof lines;
  tone?: "ink" | "label";
}) {
  return <Picture icon={icon} size={size} line={line} tone={tone} />;
}

/** A row of the menu: its picture, its name, and what there is to say of it. */
export function MenuRow({
  icon,
  name,
  count = 0,
  expanded,
  says,
  chosen = false,
  quiet = false,
  spot: spotId,
  onPress,
}: {
  icon: ReactNode;
  name: string;
  /** What screen readers say in place of what's written. */
  says?: string;
  count?: number;
  expanded?: boolean;
  chosen?: boolean;
  quiet?: boolean;
  /** The place or the space it stands for, which takes rows someone holds. */
  spot?: string;
  onPress: () => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const { isOver, spot } = useDropSpot("place", spotId);
  return (
    <Pressable
      {...spot}
      role="button"
      aria-label={says}
      aria-current={chosen ? "page" : undefined}
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        (chosen || pressed) && styles.chosen,
        isOver && { backgroundColor: colours.ink },
      ]}
    >
      <OnSpot isOver={isOver}>
        <View style={styles.icon}>{icon}</View>
        <Words kind="menuRow" tone={quiet ? "label" : "ink"} numberOfLines={1} style={styles.name}>
          {name}
        </Words>
        {count > 0 ? <Words kind="above">{count}</Words> : null}
      </OnSpot>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, radii, sizes, spacing }) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.largeMark,
    height: sizes.menuRow,
    paddingHorizontal: spacing.mark,
    borderRadius: radii.row,
  },
  chosen: { backgroundColor: colours.chosen },
  icon: { width: sizes.mark, alignItems: "center" },
  name: { flex: 1, minWidth: 0 },
}));
