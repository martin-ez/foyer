import { use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { elementOf } from "../design/moved-view";
import { Picture } from "../design/picture";
import { fromCorner, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "./frame-context";
import { PagePartsContext } from "./parts";

/** A row that leads to a page which isn't an item, such as one of Settings' own, by its name. The
 *  page grows from here. */
export function PageRow({ id, name }: { id: string; name: string }) {
  const { places, prepare } = useFrame();
  const { rows } = use(PagePartsContext);
  const styles = useStyles();
  const row = useRef<HostInstance>(null);
  const nameView = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const element = row.current && elementOf(row.current);
    const shownName = nameView.current && elementOf(nameView.current);
    rows.set(id, { id, row: element, opens: element, mark: null, name: shownName });
    return () => {
      rows.delete(id);
    };
  }, [rows, id]);
  const open = () => places.open(id, "row");
  return (
    <Pressable
      ref={row}
      role="link"
      onPressIn={() => prepare(id, "row")}
      onPress={open}
      {...opensWithEnter(open)}
      style={styles.row}
    >
      <View ref={nameView} style={fromCorner}>
        <Words kind="menuRow">{name}</Words>
      </View>
      <Picture icon="next" size={14} line="leading" tone="faint" />
    </Pressable>
  );
}

const useStyles = stylesFrom(({ sizes, spacing }) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.beside,
    minHeight: sizes.menuRow,
    paddingHorizontal: spacing.page,
  },
}));
