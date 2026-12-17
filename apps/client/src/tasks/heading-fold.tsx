import { useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { Picture } from "../design/pictures";
import { text } from "../design/styles";
import { colours, paces, sizes, spacing } from "../design/tokens";
import { inertOnWeb } from "../shell/inert";
import { useKeepFocus } from "../text/keep-focus";
import type { LeftToDo } from "./heading-folds";

/** What a heading says is left to do under it: how many tasks, or "all done" once every one is
 *  ticked. */
export function describeLeftToDo({ open }: LeftToDo): string {
  return open === 0 ? "all done" : `${open} to do`;
}

/** A heading's fold, a › while it's `folded` and a ⌄ while it isn't, which folds or unfolds it,
 *  and what's left to do under it, if it owns a task. Shown only while `shown`, fading in and out. */
export function HeadingFold({
  title,
  folded,
  left,
  shown,
  onFold,
}: {
  title: string;
  folded: boolean;
  left: LeftToDo | undefined;
  shown: boolean;
  onFold: () => void;
}) {
  const [showing] = useState(() => new Motion(shown ? 1 : 0));
  const keep = useKeepFocus();
  useLayoutEffect(() => {
    showing.to(shown ? 1 : 0, shown ? paces.fade : paces.fadeAway);
  }, [shown, showing]);
  return (
    <MovedView motion={showing} look={fadingIn} style={shown ? styles.fold : styles.away}>
      <View {...keep} {...inertOnWeb(!shown)} aria-hidden={!shown} style={styles.fold}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${folded ? "Unfold" : "Fold"} ${title}`}
          aria-expanded={!folded}
          hitSlop={(sizes.touchTarget - sizes.mark.medium) / 2}
          onPress={onFold}
          style={styles.chevron}
        >
          <View style={folded ? styles.turned : null}>
            <Picture picture="down" size={sizes.mark.small} colour={colours.faint} />
          </View>
        </Pressable>
        {left ? <Text style={[text.detail, styles.left]}>{describeLeftToDo(left)}</Text> : null}
      </View>
    </MovedView>
  );
}

const fadingIn: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

const styles = StyleSheet.create({
  fold: { flexDirection: "row", alignItems: "center", pointerEvents: "box-none" },
  away: { flexDirection: "row", alignItems: "center", pointerEvents: "none" },
  chevron: {
    width: sizes.mark.medium,
    height: sizes.mark.medium,
    marginLeft: spacing.extraSmall / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  turned: { transform: [{ rotate: "-90deg" }] },
  left: { marginLeft: spacing.small, pointerEvents: "none" },
});
