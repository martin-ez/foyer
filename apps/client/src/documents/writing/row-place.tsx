import type { ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { stylesFrom } from "../design/design";
import { useRowHeld } from "../moving/holding-context";
import type { Writer } from "../sync/sync";
import type { At } from "./editor";
import { type useRowParts, WriterChip } from "./row-pieces";

/** The views of a row that something else needs to find: all of it, what opens it, and its mark and
 *  its name. */
export type RowViews = ReturnType<typeof useRowParts>;

/** Where a row lies on its page, with what every row shows: that it's inside an item, held or
 *  chosen, and who else is writing in it. */
export function RowPlace({
  at: { paper, id, parentId },
  parts,
  writer,
  isInner = parentId !== paper.id,
  style,
  children,
  ...rest
}: {
  at: At;
  parts: RowViews;
  writer: Writer | null;
  isInner?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const styles = useStyles();
  const held = useRowHeld(id);
  return (
    <View
      ref={parts.row}
      {...rest}
      style={[
        isInner && styles.inner,
        writer !== null && styles.written,
        held === "held" && styles.held,
        style,
      ]}
    >
      {held === "chosen" ? <View style={styles.chosen} /> : null}
      {children}
      <WriterChip writer={writer} />
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii }) => ({
  inner: { paddingLeft: grow(34) },
  written: { paddingRight: grow(30) },
  held: { opacity: 0.28 },
  chosen: {
    position: "absolute",
    top: lines.hair,
    bottom: lines.hair,
    left: grow(8),
    right: grow(8),
    borderRadius: radii.tool,
    backgroundColor: colours.selected,
  },
}));
