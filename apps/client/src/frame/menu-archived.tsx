import { useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { SpaceMark, UnfoldMark } from "../design/marks";
import { Words } from "../design/words";
import { useFrame } from "./frame-context";
import type { MenuSpace } from "./library";

/** The archived spaces, folded away at the end of the menu's. A tap on one brings it back. They fold
 *  again once the menu is out of sight. */
export function ArchivedSpaces({ spaces, isSeen }: { spaces: MenuSpace[]; isSeen: boolean }) {
  const { library } = useFrame();
  const styles = useStyles();
  const [unfolded, setUnfolded] = useState(false);
  if (unfolded && !isSeen) setUnfolded(false);
  return (
    <View style={styles.archived}>
      <Pressable
        role="button"
        aria-expanded={unfolded}
        onPress={() => setUnfolded(!unfolded)}
        style={[styles.row, styles.fold]}
      >
        <View style={styles.icon}>
          <UnfoldMark unfolded={unfolded} />
        </View>
        <Words kind="menuFold">Archived</Words>
      </Pressable>
      {unfolded
        ? spaces.map(({ id, name, hue, icon }) => (
            <Pressable
              key={id}
              role="button"
              aria-label={`Bring back ${name}`}
              onPress={() => library.bringBack(id)}
              style={styles.row}
            >
              <View style={[styles.icon, styles.pale]}>
                <SpaceMark icon={icon} hue={hue} />
              </View>
              <Words kind="menuRow" tone="label" numberOfLines={1} style={styles.name}>
                {name}
              </Words>
              <Words kind="beside" style={styles.back}>
                Bring back
              </Words>
            </Pressable>
          ))
        : null}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, radii, sizes, spacing }) => ({
  archived: { marginTop: spacing.edge },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.largeMark,
    height: sizes.menuRow,
    paddingHorizontal: spacing.mark,
    borderRadius: radii.row,
  },
  fold: { height: sizes.touch },
  icon: { width: sizes.mark, alignItems: "center" },
  pale: { opacity: 0.55 },
  name: { flex: 1, minWidth: 0 },
  back: { textDecorationLine: "underline", textDecorationColor: colours.underline },
}));
