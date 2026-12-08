import type { TextBlockKind } from "@foyer/shared";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button, PictureButton } from "../design/buttons";
import { choice, chosen, joinedChoices, text, textState, useLayout } from "../design/styles";
import { spacing } from "../design/tokens";
import { Bar } from "../shell/bars";
import { blockKindNames } from "./page-text";
import type { TextEditing } from "./text-editing";

const kinds: TextBlockKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "bulleted",
  "numbered",
];

type TextToolsProps = {
  editing: TextEditing;
  /** The kind of the block the cursor is in, if any. */
  focusedKind: TextBlockKind | null;
  /** Called to split the group before the block the cursor is in. */
  onSplit: () => void;
};

const offline = "Text can't be changed while offline.";

/** The controls for a page's text, above it: adding text, and while a group is edited, the kind of
 *  the block the cursor is in, its nesting, bold and italic, splitting the group before that block,
 *  joining the group below onto it, and deleting it. Offline, it says text can't be changed. */
export function TextBar({ editing, focusedKind, onSplit }: TextToolsProps) {
  const { wide } = useLayout();
  if (!editing.editable) {
    return (
      <Bar>
        <Button title="Add text" disabled onPress={() => {}} />
        <Text style={styles.note}>{offline}</Text>
      </Bar>
    );
  }
  if (editing.placing) {
    return (
      <Bar>
        <Placing editing={editing} />
      </Bar>
    );
  }
  if (editing.groupId === null) {
    return (
      <Bar>
        <Button title="Add text" onPress={editing.startPlacing} />
      </Bar>
    );
  }
  return (
    <Bar oneLine>
      <EditingTools editing={editing} focusedKind={focusedKind} onSplit={onSplit} wraps={wide} />
      <Button title="Done" look="ink" onPress={editing.finish} />
    </Bar>
  );
}

/** Whether the text's tools take a page's whole bar: while text is placed or a group edited. */
export function textTakesBar(editing: TextEditing): boolean {
  return editing.editable && (editing.placing || editing.groupId !== null);
}

/** Adding text, as a picture among a page's tools in its bar. Offline, it's off, and says text
 *  can't be changed. */
export function AddText({ editing }: { editing: TextEditing }) {
  if (editing.editable) {
    return <PictureButton label="Add text" picture="text" onPress={editing.startPlacing} />;
  }
  return (
    <View style={styles.line}>
      <Text style={styles.note}>{offline}</Text>
      <PictureButton label="Add text" picture="text" disabled onPress={() => {}} />
    </View>
  );
}

/** The text's tools across a page's whole bar, in its place, while text is placed or a group is
 *  edited: what `TextBar` holds then, on one line that scrolls sideways, with Done at its end. */
export function TextAcross({ editing, focusedKind, onSplit }: TextToolsProps) {
  if (editing.placing) {
    return (
      <View style={styles.across}>
        <Placing editing={editing} />
      </View>
    );
  }
  return (
    <View style={styles.across}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scrolls}
        contentContainerStyle={styles.line}
      >
        <EditingTools editing={editing} focusedKind={focusedKind} onSplit={onSplit} wraps={false} />
      </ScrollView>
      <Button title="Done" look="ink" onPress={editing.finish} />
    </View>
  );
}

function Placing({ editing }: { editing: TextEditing }) {
  return (
    <>
      <Text style={styles.note}>Tap the page where the text goes.</Text>
      <Button title="Cancel" onPress={editing.cancelPlacing} />
    </>
  );
}

function EditingTools({
  editing,
  focusedKind,
  onSplit,
  wraps,
}: TextToolsProps & { wraps: boolean }) {
  const isList = focusedKind === "bulleted" || focusedKind === "numbered";
  return (
    <>
      <View
        style={[styles.kinds, wraps ? styles.wrapping : null]}
        accessibilityRole="radiogroup"
        accessibilityLabel="Block type"
      >
        {kinds.map((kind) => {
          const picked = kind === focusedKind;
          return (
            <Pressable
              key={kind}
              accessibilityRole="radio"
              aria-checked={picked}
              disabled={focusedKind === null}
              onPress={() => editing.setKind(kind)}
              style={[styles.kind, picked ? styles.picked : null]}
            >
              <Text style={picked ? styles.pickedName : styles.name}>{blockKindNames[kind]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button title="Outdent" disabled={!isList} onPress={() => editing.indent(-1)} />
      <Button title="Indent" disabled={!isList} onPress={() => editing.indent(1)} />
      <Button
        title="Bold"
        disabled={focusedKind === null}
        onPress={() => editing.toggleStyle("bold")}
      />
      <Button
        title="Italic"
        disabled={focusedKind === null}
        onPress={() => editing.toggleStyle("italic")}
      />
      <Button title="Split here" disabled={!editing.canSplit} onPress={onSplit} />
      <Button title="Join the text below" disabled={!editing.canJoin} onPress={editing.joinBelow} />
      <Button title="Delete text" onPress={editing.remove} />
    </>
  );
}

const styles = StyleSheet.create({
  note: text.message,
  kinds: joinedChoices,
  wrapping: { flexWrap: "wrap", flexShrink: 1, maxWidth: "100%" },
  kind: choice,
  picked: chosen,
  name: text.message,
  pickedName: { ...text.message, ...textState.chosen },
  across: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.small },
  scrolls: { flex: 1 },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.small },
});
