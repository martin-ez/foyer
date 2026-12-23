import { use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { hasMouse } from "../design/device";
import { WriterMark } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { Picture } from "../design/picture";
import { keepsCaret } from "../design/views";
import { PagePartsContext } from "../frame/parts";
import { useHousehold } from "../household/household-context";
import type { Writer } from "../sync/sync";
import { useEditor } from "./editor-context";

/** Says who else is writing in a row, or nothing while nobody is. */
export function WriterChip({ writer }: { writer: Writer | null }) {
  const household = useHousehold();
  const styles = useStyles();
  if (!writer) return null;
  const pen = household.penOf(writer.memberId);
  return (
    <View style={styles.writer}>
      <WriterMark name={household.nameOf(writer.memberId)} pen={pen} />
    </View>
  );
}

/** Opens the page of the row someone is typing in, called `name`. `beside` leaves room for what
 *  shows what's inside it, and `at` is how far down its words start. */
export function OpenArrow({
  name,
  beside,
  at,
}: {
  name: string;
  beside: boolean;
  at?: { paddingTop: number };
}) {
  const editor = useEditor();
  const { grow } = useDesign();
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={`Open ${name}`}
      {...keepsCaret}
      onPress={() => editor.open()}
      style={[
        styles.arrow,
        hasMouse() && styles.narrowArrow,
        beside && styles.arrowBeside,
        at && { top: at.paddingTop - grow(7) },
      ]}
    >
      <Picture icon="open" size={16} line="strong" tone="faint" />
    </Pressable>
  );
}

/** Refs for a row and its parts, which moves between pages take hold of by the row's `id`, or by its
 *  `place` where the page can have several of the same item. */
export function useRowParts(id: string, place = id) {
  const { rows } = use(PagePartsContext);
  const row = useRef<HostInstance>(null);
  const opens = useRef<HostInstance>(null);
  const mark = useRef<HostInstance>(null);
  const name = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const element = (view: HostInstance | null) => view && elementOf(view);
    rows.set(place, {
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
      rows.delete(place);
    };
  }, [rows, id, place]);
  return { row, opens, mark, name };
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  arrow: {
    position: "absolute",
    zIndex: 2,
    right: 0,
    top: 0,
    width: grow(40),
    height: grow(40),
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: grow(3),
  },
  narrowArrow: { width: grow(26) },
  arrowBeside: { right: grow(36) },
  writer: {
    position: "absolute",
    right: spacing.mark,
    top: spacing.row,
    pointerEvents: "none",
  },
}));
