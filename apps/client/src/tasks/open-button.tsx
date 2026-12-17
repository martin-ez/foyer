import { useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, type TextStyle, View } from "react-native";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { Picture } from "../design/pictures";
import { colours, listText, paces, radii, sizes } from "../design/tokens";
import { inertOnWeb } from "../shell/inert";
import { useKeepFocus } from "../text/keep-focus";
import { BesideWords } from "./beside-words";

/** The round button that opens a task, at the end of the last line of its title `text`, set as
 *  `look`, there only while `shown` and as it fades away. Without `onOpen` it's only drawn. */
export function OpenBeside({
  text,
  look,
  shown,
  onOpen,
}: {
  text: string;
  look: TextStyle;
  shown: boolean;
  onOpen?: () => void;
}) {
  const [kept, setKept] = useState(shown);
  if (shown && !kept) setKept(true);
  if (!kept) return null;
  return (
    <BesideWords text={text} look={look}>
      <OpenButton title={text} shown={shown} onOpen={onOpen} onGone={() => setKept(false)} />
    </BesideWords>
  );
}

/** The round button beside a task's title, with a few lines in it, that opens the task's document,
 *  named by the task's `title` for screen readers. It fades in, and out once not `shown`, then
 *  `onGone`; out of sight it takes no touches. Without `onOpen` it's only drawn, beside the title
 *  of a row that opens the task wherever it's tapped. */
export function OpenButton({
  title,
  shown,
  onOpen,
  onGone,
}: {
  title: string;
  shown: boolean;
  onOpen?: () => void;
  onGone?: () => void;
}) {
  const [showing] = useState(() => new Motion(0));
  const keep = useKeepFocus();
  // biome-ignore lint/correctness/useExhaustiveDependencies: it goes once it has faded away.
  useLayoutEffect(() => {
    if (shown) showing.to(1, paces.fade);
    else showing.to(0, paces.fadeAway, ({ finished }) => finished && onGone?.());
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
