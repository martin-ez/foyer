import type { ReactNode } from "react";
import { Pressable, type StyleProp, View, type ViewStyle } from "react-native";
import { stylesFrom } from "./design";
import { type ItemIcon, itemIcons } from "./icons";
import { Picture } from "./picture";
import { keepsCaret, turnsWithSpace } from "./views";

const names = Object.keys(itemIcons) as ItemIcon[];

/** The icons someone can pick, after having none, which `none` draws and `saysNone` calls. The one
 *  that's `picked` is light on ink. `style` lays them all out, and `room` gives each its room. */
export function IconChoices({
  picked,
  none,
  saysNone,
  style,
  room,
  onPick,
}: {
  picked: ItemIcon | null;
  none: ReactNode;
  saysNone: string;
  style: StyleProp<ViewStyle>;
  room: StyleProp<ViewStyle>;
  onPick: (icon: ItemIcon | null) => void;
}) {
  const styles = useStyles();
  return (
    <View role="radiogroup" aria-label="Icon" style={[styles.icons, style]}>
      {[null, ...names].map((name) => {
        const isPicked = name === picked;
        const pick = () => onPick(name);
        return (
          <Pressable
            key={name}
            role="radio"
            aria-label={name === null ? saysNone : wordsOf(name)}
            aria-checked={isPicked}
            {...keepsCaret}
            {...turnsWithSpace(pick)}
            onPress={pick}
            style={room}
          >
            <View style={[styles.icon, isPicked && styles.picked]}>
              {name === null ? (
                none
              ) : (
                <Picture icon={name} size={22} tone={isPicked ? "onInk" : "strong"} />
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function wordsOf(name: string): string {
  const words = name.replace(/-\d/, "").replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const useStyles = stylesFrom(({ colours, grow, radii }) => ({
  icons: { flexDirection: "row", flexWrap: "wrap" },
  icon: {
    height: grow(44),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.row,
  },
  picked: { backgroundColor: colours.ink },
}));
