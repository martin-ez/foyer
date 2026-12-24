import { useRef } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { Button } from "../design/button";
import { Card } from "../design/card";
import { stylesFrom } from "../design/design";
import { Entering } from "../design/entering";
import { useFocusWhile } from "../design/focus";
import { track } from "../design/moved-look";
import { paces } from "../design/tokens";
import { Words } from "../design/words";
import { useOpenThing } from "./open-things";
import { type Question, question } from "./questions";
import { useStore } from "./store";

const shown = { opacity: track(0, 1) };

/** Asks the question there is, over everything else. Anything but going ahead, such as a tap beside
 *  it or Back, counts as a no. */
export function QuestionView() {
  const asked = useStore(question);
  return asked ? <Asking {...asked} /> : null;
}

function Asking({ title, words, stay, go }: Question) {
  const styles = useStyles();
  const dialog = useRef<HostInstance>(null);
  const close = () => question.set(null);
  useFocusWhile(dialog);
  useOpenThing("question", true, close);
  return (
    <Entering look={shown} pace={paces.small} style={StyleSheet.absoluteFill}>
      <View style={styles.behind}>
        <Pressable aria-hidden tabIndex={-1} onPress={close} style={StyleSheet.absoluteFill} />
        <Card
          ref={dialog}
          role="alertdialog"
          aria-modal
          aria-label={title}
          tabIndex={-1}
          style={styles.dialog}
        >
          <Words kind="question" role="heading" aria-level={2}>
            {title}
          </Words>
          <Words kind="text" tone="ink" style={styles.words}>
            {words}
          </Words>
          <View style={styles.answers}>
            <Button title={stay} main onPress={close} />
            <Button
              title={go.title}
              onPress={() => {
                close();
                go.onPress();
              }}
            />
          </View>
        </Card>
      </View>
    </Entering>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  behind: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.page,
    backgroundColor: colours.dim,
  },
  dialog: {
    width: "100%",
    maxWidth: grow(340),
    padding: spacing.dialog,
    borderRadius: radii.dialog,
    outlineWidth: 0,
  },
  words: { paddingTop: spacing.close, paddingBottom: spacing.mark },
  answers: { gap: spacing.close + 2 },
}));
