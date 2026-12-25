import type { Ref } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { ItemName } from "../design/item-name";
import { ItemMark, SpaceMark } from "../design/marks";
import { useTicking } from "../design/ticking";
import { opensWithEnter } from "../design/views";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { useIsOpened } from "../frame/parts";
import { TickButton } from "../frame/tick-button";
import { useClock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { iconOf, itemFacts, spaceName } from "../household/item-facts";
import { useEditor } from "./editor-context";

/** Something that lives elsewhere, as a row: its own mark, its name underlined in its space's
 *  colour, and where it lives. It opens over the page it's on, and a tick on it is the item's own.
 *  `row` is the row it's in, to come back to, and `since` when the page opened. */
export function LinkedItem({
  id,
  row,
  since,
  ref,
}: {
  id: string;
  row?: string;
  since: number;
  ref?: Ref<HostInstance>;
}) {
  const editor = useEditor();
  const household = useHousehold();
  const clock = useClock();
  const { open: openPage, prepare } = useFrame();
  const { colours } = useDesign();
  const isOpened = useIsOpened(id, row ?? "", true);
  const styles = useStyles();
  const item = useView((view) => {
    const found = view.item(id);
    if (!found) return null;
    const space = spaceName(view, found.spaceId) || "No name";
    const isSpace = found.space !== undefined;
    return {
      ...itemFacts(view, found, { clock, since }),
      name: isSpace ? space : found.title,
      isSpace,
      icon: iconOf(found),
      space,
    };
  });
  const pen = item?.tickedBy ? household.penOf(item.tickedBy) : null;
  const ticking = useTicking(pen !== null);
  if (!item) return null;
  const spoken = item.name || "No name";
  const open = () => openPage(id, "link", row);
  const ticked = pen ? { tickedBy: pen } : {};
  return (
    <View>
      <View style={styles.item}>
        {item.isSpace ? (
          <View style={styles.tab}>
            <SpaceMark icon={item.icon} hue={item.hue} />
          </View>
        ) : (
          <ItemMark mark={item.mark} hue={item.hue} ticking={ticking.motion} {...ticked} />
        )}
        <View style={styles.words}>
          <WholeWords words={item.name} kind="item">
            {(shown) => (
              <ItemName
                name={shown}
                kind="item"
                ticking={ticking}
                underline={colours.hues[item.hue].link}
                tint={isOpened ? colours.hues[item.hue].clicked : undefined}
                {...ticked}
              />
            )}
          </WholeWords>
          {item.isSpace ? null : <Words kind="detail">{`in ${item.space}`}</Words>}
        </View>
      </View>
      <Pressable
        ref={ref}
        role="link"
        aria-label={item.isSpace ? spoken : `${spoken}, in ${item.space}`}
        onPressIn={() => prepare(id, "link")}
        onPress={open}
        {...opensWithEnter(open)}
        style={StyleSheet.absoluteFill}
      />
      {item.task ? (
        <TickButton
          name={spoken}
          ticked={pen !== null}
          onPress={() => editor.tick(id, item.occurrence, pen === null)}
          style={styles.tick}
        />
      ) : null}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.mark,
    paddingVertical: spacing.row,
    paddingHorizontal: spacing.page,
  },
  tab: { width: sizes.mark, height: sizes.mark, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, minWidth: 0 },
  tick: {
    position: "absolute",
    left: spacing.page - grow(11),
    top: spacing.row - grow(11),
    width: sizes.touch,
    height: sizes.touch,
  },
}));
