import { limitSpaceName } from "@foyer/shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { spacing } from "../design/tokens";

/** A field to rename the space called `name`, with Save and Cancel, and why the household would
 *  refuse what's written, as `problemWith` says, before it's saved. `onDone` is called once it's
 *  saved or cancelled; a name that doesn't change isn't sent. */
export function RenameSpace({
  name,
  problemWith,
  onRename,
  onDone,
}: {
  name: string;
  problemWith: (name: string) => string | null;
  onRename: (name: string) => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const problem = problemWith(draft);
  const save = () => {
    if (problem) return;
    if (draft.trim() !== name) onRename(draft);
    onDone();
  };

  return (
    <View style={styles.rename}>
      <Field
        label={`New name for ${name}`}
        value={draft}
        onChangeText={(text) => setDraft(limitSpaceName(text))}
        onSubmitEditing={save}
        problem={problem}
        autoFocus
      />
      <View style={styles.row}>
        <Button title="Save" look="ink" disabled={problem !== null} onPress={save} />
        <Button title="Cancel" onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rename: { gap: spacing.small, paddingVertical: spacing.extraSmall },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
});
