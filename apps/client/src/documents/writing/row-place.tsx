import type { ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { stylesFrom } from "../design/design";
import { useRowHeld } from "../moving/holding-context";
import { FoundTint, LitRow, useFadingStyle } from "../moving/lit-row";
import { useSorted } from "../moving/sorting-context";
import type { Writer } from "../sync/sync";
import type { At } from "./editor";
import { type useRowParts, WriterChip } from "./row-pieces";

/** The views of a row that something else needs to find: all of it, what opens it, and its mark and
 *  its name. */
export type RowViews = ReturnType<typeof useRowParts>;

/** Where a row lies on its page, with what every row shows: that it's inside an item, held, chosen
 *  or being sorted, and who else is writing in it. */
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
  const sorted = useSorted(paper, isInner ? parentId : id);
  const fading = useFadingStyle(sorted === "faded");
  return (
    <View
      ref={parts.row}
      {...rest}
      style={[
        isInner && styles.inner,
        writer !== null && styles.written,
        held === "held" && styles.held,
        fading,
        style,
      ]}
    >
      {held === "chosen" || sorted === "lit" ? <LitRow /> : null}
      <FoundTint paper={paper} id={id} />
      {children}
      <WriterChip writer={writer} />
    </View>
  );
}

const useStyles = stylesFrom(({ grow }) => ({
  inner: { paddingLeft: grow(34) },
  written: { paddingRight: grow(30) },
  held: { opacity: 0.28 },
}));
