import type { Hue } from "../../design/colours";
import { stylesFrom } from "../../design/design";
import { IconChoices } from "../../design/icon-choices";
import type { ItemIcon } from "../../design/icons";
import type { Mark } from "../../design/mark";
import { ItemMark } from "../../design/marks";
import { useEditor } from "../editor-context";

/** The pictures an item can have as its mark. The first is `plain`, the mark it has without one. */
export function IconPanel({ icon, plain, hue }: { icon: ItemIcon | null; plain: Mark; hue: Hue }) {
  const editor = useEditor();
  const styles = useStyles();
  return (
    <IconChoices
      picked={icon}
      none={<ItemMark mark={plain} hue={hue} />}
      saysNone="No icon of its own"
      style={styles.icons}
      room={styles.icon}
      onPick={(picked) => {
        editor.setIcon(picked);
        editor.closePanel();
      }}
    />
  );
}

const useStyles = stylesFrom(({ colours, radii, spacing }) => ({
  icons: {
    gap: spacing.close,
    paddingVertical: spacing.mark,
    paddingHorizontal: spacing.edge,
  },
  icon: {
    flexBasis: "12%",
    flexGrow: 1,
    borderRadius: radii.row,
    backgroundColor: colours.card,
  },
}));
