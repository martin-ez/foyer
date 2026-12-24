import { useEffect } from "react";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { IconChoices } from "../../design/icon-choices";
import type { ItemIcon } from "../../design/item-icons";
import { useKeyboardHeight } from "../../design/keyboard";
import type { Mark } from "../../design/mark";
import { ItemMark } from "../../design/marks";
import { useEditor } from "../editor-context";

/** The icons an item can have as its mark. Having none is `plain`, the mark it has without one. */
export function IconPanel({
  title,
  icon,
  plain,
  hue,
  onSearching,
}: {
  title: string;
  icon: ItemIcon | null;
  plain: Mark;
  hue: Hue;
  onSearching: (isSearching: boolean) => void;
}) {
  const editor = useEditor();
  const { edges } = useDesign();
  const styles = useStyles();
  const keyboard = useKeyboardHeight();
  useEffect(() => () => onSearching(false), [onSearching]);
  return (
    <IconChoices
      title={title}
      picked={icon}
      none={<ItemMark mark={plain} hue={hue} />}
      saysNone="No icon of its own"
      style={styles.icons}
      room={styles.icon}
      foot={Math.max(keyboard, edges.bottom)}
      onSearching={onSearching}
      onPick={(picked) => {
        editor.setIcon(picked);
        editor.closePanel();
      }}
    />
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  icons: {
    width: "100%",
    maxWidth: grow(520),
    alignSelf: "center",
    paddingTop: spacing.mark,
    paddingHorizontal: spacing.beside,
  },
  icon: { width: "14.28%", minWidth: grow(44), padding: grow(2) },
}));
