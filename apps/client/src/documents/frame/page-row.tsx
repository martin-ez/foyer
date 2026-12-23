import { use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { elementOf } from "../design/moved-view";
import { Picture } from "../design/picture";
import { fromCorner, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "./frame-context";
import { PagePartsContext } from "./parts";

/** A row that leads to a page which isn't an item, such as one of Settings' own, by its name, with
 *  what it `says` at the end. One that `leads` is as large as a heading. The page grows from
 *  here. */
export function PageRow({
  id,
  name,
  says,
  leads = false,
}: {
  id: string;
  name: string;
  says?: string;
  leads?: boolean;
}) {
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
      style={[styles.row, leads ? styles.leading : styles.following]}
    >
      <View ref={nameView} style={[styles.name, fromCorner]}>
        <Words kind={leads ? "heading" : "menuRow"}>{name}</Words>
      </View>
      {says ? <Words kind="facts">{says}</Words> : null}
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
    paddingHorizontal: spacing.page,
  },
  leading: { paddingTop: spacing.page + spacing.close, paddingBottom: spacing.close },
  following: { minHeight: sizes.menuRow },
  name: { marginRight: "auto" },
}));
