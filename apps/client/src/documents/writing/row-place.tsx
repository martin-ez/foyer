import { type ReactNode, use, useLayoutEffect, useRef } from "react";
import { type HostInstance, type StyleProp, View, type ViewStyle } from "react-native";
import { stylesFrom } from "../design/design";
import { WriterMark } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { PagePartsContext } from "../frame/parts";
import { useHousehold } from "../household/household-context";
import { useRowHeld } from "../moving/holding-context";
import type { Writer } from "../sync/sync";
import type { At } from "./editor";

/** The views of a row that something else needs to find: all of it, what opens it, and its mark and
 *  its name. */
export type RowViews = ReturnType<typeof useRowParts>;

/** Where a row lies on its page, with what every row shows: that it's inside an item, held or
 *  chosen, and who else is writing in it. */
export function RowPlace({
  at: { paper, id, parentId },
  parts,
  writer,
  style,
  children,
  ...rest
}: {
  at: At;
  parts: RowViews;
  writer: Writer | null;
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
        parentId !== paper.id && styles.inner,
        writer !== null && styles.written,
        held === "held" && styles.held,
        style,
      ]}
    >
      {held === "chosen" ? <View style={styles.chosen} /> : null}
      {children}
      {writer ? <WriterChip writer={writer} /> : null}
    </View>
  );
}

function WriterChip({ writer: { memberId } }: { writer: Writer }) {
  const household = useHousehold();
  const styles = useStyles();
  return (
    <View style={styles.writer}>
      <WriterMark name={household.nameOf(memberId)} pen={household.penOf(memberId)} />
    </View>
  );
}

/** The views of the row `id`, which its page finds it by while it's there. */
export function useRowParts(id: string) {
  const { rows } = use(PagePartsContext);
  const row = useRef<HostInstance>(null);
  const opens = useRef<HostInstance>(null);
  const mark = useRef<HostInstance>(null);
  const name = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const element = (view: HostInstance | null) => view && elementOf(view);
    rows.set(id, {
      id,
      get row() {
        return element(row.current);
      },
      get opens() {
        return element(opens.current);
      },
      get mark() {
        return element(mark.current);
      },
      get name() {
        return element(name.current);
      },
    });
    return () => {
      rows.delete(id);
    };
  }, [rows, id]);
  return { row, opens, mark, name };
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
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
  writer: {
    position: "absolute",
    right: spacing.mark,
    top: spacing.row,
    pointerEvents: "none",
  },
}));
