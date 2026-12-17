import { useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { Picture } from "../design/pictures";
import { colours, listText, paces, radii, sizes } from "../design/tokens";
import { inertOnWeb } from "../shell/inert";
import { useKeepFocus } from "../text/keep-focus";

/** The round button beside a task's title, with a few lines in it, that opens the task's document,
 *  named by the task's `title` for screen readers. Shown only while `shown`, fading in and out,
 *  and out of sight it takes no touches. Without `onOpen` it's only drawn, beside the title of a
 *  row that opens the task wherever it's tapped. */
export function OpenButton({
  title,
  shown,
  onOpen,
}: {
  title: string;
  shown: boolean;
  onOpen?: () => void;
}) {
  const [showing] = useState(() => new Motion(shown ? 1 : 0));
  const keep = useKeepFocus();
  useLayoutEffect(() => {
    showing.to(shown ? 1 : 0, shown ? paces.fade : paces.fadeAway);
  }, [shown, showing]);
  const lines = <Picture picture="document" size={open.lines} colour={open.ink} />;
  return (
    <MovedView
      motion={showing}
      look={fadingIn}
      style={shown && onOpen ? styles.shown : styles.away}
    >
      {onOpen ? (
        <View {...keep} {...inertOnWeb(!shown)} aria-hidden={!shown}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${title}`}
            hitSlop={(sizes.touchTarget - open.size) / 2}
            onPress={onOpen}
            style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}
          >
            {lines}
          </Pressable>
        </View>
      ) : (
        <View aria-hidden style={styles.button}>
          {lines}
        </View>
      )}
    </MovedView>
  );
}

const { open } = listText;

const fadingIn: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

const styles = StyleSheet.create({
  shown: { marginLeft: open.gap, pointerEvents: "box-none" },
  away: { marginLeft: open.gap, pointerEvents: "none" },
  button: {
    width: open.size,
    height: open.size,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
    borderWidth: open.rim.width,
    borderColor: open.rim.colour,
  },
  pressed: { backgroundColor: colours.shade },
});
