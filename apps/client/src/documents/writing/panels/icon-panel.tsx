import { Pressable, View } from "react-native";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { Drawing, Path } from "../../design/drawing";
import { type ItemIcon, itemIcons } from "../../design/icons";
import type { Mark } from "../../design/mark";
import { ItemMark } from "../../design/marks";
import { lines } from "../../design/tokens";
import { keepsCaret } from "../../design/views";
import { useEditor } from "../editor-context";

const names = Object.keys(itemIcons) as ItemIcon[];

/** The pictures an item can have as its mark. The first is `plain`, the mark it has without one. */
export function IconPanel({ icon, plain, hue }: { icon: ItemIcon | null; plain: Mark; hue: Hue }) {
  const editor = useEditor();
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const pick = (picked: ItemIcon | null) => {
    editor.setIcon(picked);
    editor.closePanel();
  };
  return (
    <View role="radiogroup" aria-label="Icon" style={styles.icons}>
      <Pressable
        role="radio"
        aria-label="No icon of its own"
        aria-checked={icon === null}
        {...keepsCaret}
        onPress={() => pick(null)}
        style={[styles.icon, icon === null && styles.chosen]}
      >
        <ItemMark mark={plain} hue={hue} />
      </Pressable>
      {names.map((name) => (
        <Pressable
          key={name}
          role="radio"
          aria-label={wordsOf(name)}
          aria-checked={icon === name}
          {...keepsCaret}
          onPress={() => pick(name)}
          style={[styles.icon, icon === name && styles.chosen]}
        >
          <Drawing width={grow(22)} height={grow(22)} box={[24, 24]}>
            <Path
              d={itemIcons[name]}
              stroke={icon === name ? colours.onInk : colours.ink}
              strokeWidth={lines.itemIcon}
            />
          </Drawing>
        </Pressable>
      ))}
    </View>
  );
}

function wordsOf(name: string): string {
  const words = name.replace(/-\d/, "").replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  icons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.close,
    paddingVertical: spacing.mark,
    paddingHorizontal: spacing.edge,
  },
  icon: {
    flexBasis: "12%",
    flexGrow: 1,
    height: grow(44),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.row,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
}));
