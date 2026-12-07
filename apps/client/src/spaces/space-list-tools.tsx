import { limitItemTitle } from "@foyer/shared";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { Bar } from "../shell/bars";
import type { HouseholdSync } from "../sync/household-sync";

/** Which panel a space's view shows over its list: the spaces, or all the lists. */
export type SpacePanel = "spaces" | "lists";

/** A band under a space's title: a field that adds a task to the space, and the buttons that show
 *  the spaces and all the lists over the list. */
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
      <Field
        label="New task"
        labelHidden
        style={styles.grow}
        value={title}
        onChangeText={(text) => setTitle(limitItemTitle(text))}
        onSubmitEditing={add}
        placeholder="New task"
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
});
