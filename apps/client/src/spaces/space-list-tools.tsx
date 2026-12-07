import { limitItemTitle } from "@foyer/shared";
import { useState } from "react";
import { StyleSheet, TextInput } from "react-native";
import { Button } from "../design/buttons";
import { field } from "../design/styles";
import { Bar } from "../shell/bars";
import type { HouseholdSync } from "../sync/household-sync";

/** Which panel a space's view shows over its list: the spaces, or all the lists. */
export type SpacePanel = "spaces" | "lists";

/** A band under a space's title with what its boards don't hold yet: a field that adds a task to
 *  the space, and the buttons that show the spaces and all the lists over the list. */
export function SpaceListTools({
  spaceId,
  sync,
  panel,
  onPanel,
}: {
  spaceId: string;
  sync: HouseholdSync;
  panel: SpacePanel | null;
  onPanel: (panel: SpacePanel | null) => void;
}) {
  const [title, setTitle] = useState("");
  const blocked = sync.titleProblem(title) !== null;
  const add = () => {
    if (blocked) return;
    sync.addTask(spaceId, title);
    setTitle("");
  };
  const toggle = (which: SpacePanel) => onPanel(panel === which ? null : which);

  return (
    <Bar oneLine>
      <TextInput
        style={[styles.input, styles.grow]}
        value={title}
        onChangeText={(text) => setTitle(limitItemTitle(text))}
        onSubmitEditing={add}
        placeholder="New task"
        accessibilityLabel="New task"
      />
      <Button title="Add task" look="ink" disabled={blocked} onPress={add} />
      <Button
        title={panel === "spaces" ? "Hide spaces" : "Spaces"}
        onPress={() => toggle("spaces")}
      />
      <Button
        title={panel === "lists" ? "Hide all lists" : "All lists"}
        onPress={() => toggle("lists")}
      />
    </Bar>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 120 },
  input: field,
});
