import { itemStickerSize, limitItemTitle, pageMargin, pageSizeFor } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { Field } from "../design/field";
import { moveAt, useReduceMotion } from "../design/motion";
import { clipped } from "../design/styles";
import { colours, lines, paces, radii, sizes } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { useCloseLayer } from "../shell/layers";
import { useKeepPointer } from "../text/keep-pointer";
import { unfold } from "./folds";

const page = pageSizeFor("item");
const height = itemStickerSize.height;
const ring = sizes.sticker.twoLines.tick;

/** The line on a task's page, laid out in the page's points, where the cursor waits for the tasks
 *  under it: at the next free spot for their stickers, so that each Return adds one there, as a
 *  sticker, and clears the line, which moves on below it. Escape closes the page. */
export function UnderItLine({ task }: { task: Item }) {
  const { member, state, sync } = useHousehold();
  const close = useCloseLayer();
  const keep = useKeepPointer();
  const reduce = useReduceMotion();
  const [title, setTitle] = useState("");
  const spot = sync.nextSpotUnder(task.id);
  const [top] = useState(() => new Animated.Value(spot.y));

  useEffect(() => {
    if (reduce) {
      top.setValue(spot.y);
      return;
    }
    const moving = moveAt(top, spot.y, paces.settle, false);
    moving.start();
    return () => moving.stop();
  }, [top, spot.y, reduce]);

  const add = () => {
    if (sync.titleProblem(title) !== null) return;
    if (sync.addTaskUnder(task.id, title) === null) return;
    unfold(member.id, task.id, state.items);
    setTitle("");
  };

  return (
    <Animated.View
      style={[
        styles.line,
        { left: spot.x, top, width: Math.max(0, page.width - spot.x - pageMargin), height },
      ]}
    >
      <View {...keep} style={styles.across}>
        <View style={styles.start}>
          <View style={styles.ring} />
        </View>
        <Field
          label="New task under it"
          labelHidden
          plain
          look="note"
          style={styles.field}
          value={title}
          onChangeText={(typed) => setTitle(limitItemTitle(typed))}
          onSubmitEditing={add}
          submitBehavior="submit"
          blurOnSubmit={false}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === "Escape") close();
          }}
          autoFocus
          placeholder="Under it"
        />
      </View>
      <View style={styles.rule} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { position: "absolute", pointerEvents: "auto" },
  across: { flex: 1, flexDirection: "row", alignItems: "center" },
  start: { width: height, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  ring: {
    ...clipped,
    width: ring,
    height: ring,
    borderRadius: radii.round,
    borderWidth: lines.stroke,
    borderColor: colours.faint,
  },
  field: { flex: 1, minWidth: 0 },
  rule: { height: lines.hairline, backgroundColor: colours.outline },
});
