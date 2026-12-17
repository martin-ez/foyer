import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, type TextStyle, View } from "react-native";
import { lines } from "../design/tokens";
import { FieldHandwriting, takesHandwriting } from "../ink/field-handwriting";
import { TaskWords } from "./task-words";
import { RingTick, useTickInk } from "./tick-ink";

/** Writing a new task with the Pencil: once it rests with every word read, `onWritten` makes the
 *  task of the words, and a tap makes it at once with the caret in it, `typing`. A tap with nothing
 *  written is `onTap`'s. Words still waiting make the task as the place goes. */
export function useTaskWords({
  onWritten,
  onTap,
}: {
  onWritten: (words: string, typing: boolean) => void;
  onTap?: () => void;
}): TaskWords {
  const latest = useRef({ onWritten, onTap });
  latest.current = { onWritten, onTap };
  const [, setWords] = useState("");
  const [words] = useState(
    () =>
      new TaskWords({
        written: (written, typing) => latest.current.onWritten(written, typing),
        tapped: () => latest.current.onTap?.(),
        changed: setWords,
      }),
  );
  useEffect(() => () => words.leave(), [words]);
  return words;
}

/** A line where the Pencil writes a new task, `writable` while the place can take one: the words
 *  written wait in it in `look`, after a task's ring, `ring` wide, in a column `column` wide and
 *  `height` tall. While nothing is written, it shows `mark` in the column and `children` after it.
 *  `fills` stretches it to the height of the view holding it, for the Pencil to write anywhere. */
export function WrittenTask({
  writing,
  writable,
  look,
  ring,
  column,
  height,
  fills = false,
  mark = null,
  children = null,
}: {
  writing: TaskWords;
  writable: boolean;
  look: TextStyle;
  ring: number;
  column: number;
  height: number;
  fills?: boolean;
  mark?: ReactNode;
  children?: ReactNode;
}) {
  const ink = useTickInk(null);
  const written = writing.words !== "";
  return (
    <View style={fills ? styles.filling : styles.row}>
      <View style={{ width: column }}>
        {written ? (
          <View style={[styles.ring, { height }]}>
            <RingTick size={ring} line={lines.stroke} ink={ink} pressed={false} />
          </View>
        ) : (
          mark
        )}
      </View>
      <FieldHandwriting
        value={writing.words}
        onChangeText={writable ? (text) => writing.write(text) : undefined}
        spaced
        multiline
        inset={0}
        textStyle={look}
        onInk={(inked) => writing.inked(inked)}
        onUnread={(unread) => writing.unread(unread)}
        onPencilTap={() => writing.pencilTapped()}
        style={styles.words}
      >
        {takesHandwriting ? (
          <TextInput
            value={writing.words}
            editable={false}
            multiline
            scrollEnabled={false}
            aria-hidden
            accessible={false}
            style={[styles.input, look, { minHeight: height }, written ? null : styles.unseen]}
          />
        ) : null}
        {written ? null : children}
      </FieldHandwriting>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  filling: { flex: 1, flexDirection: "row" },
  ring: { justifyContent: "center" },
  words: { flex: 1 },
  input: {
    padding: 0,
    margin: 0,
    borderWidth: 0,
    outlineStyle: "solid",
    outlineWidth: 0,
    pointerEvents: "none",
  },
  unseen: { position: "absolute", left: 0, right: 0, top: 0, opacity: 0 },
});
