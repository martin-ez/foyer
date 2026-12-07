import { limitItemTitle } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, RoundButton } from "../design/buttons";
import { Field } from "../design/field";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { Sheet, SheetBody } from "../shell/sheets";

/** The capture, on a sheet: a line that adds a task to the member's Inbox with each title entered,
 *  then says which it added until the next is typed, and clears for it. Nothing asks for a space, a
 *  date or a kind. */
export function CaptureSheet({ onClose }: { onClose: () => void }) {
  const { state, sync } = useHousehold();
  const [title, setTitle] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const inbox = state.spaces.find(({ kind }) => kind === SpaceKind.INBOX);
  const blocked = !inbox || sync.titleProblem(title) !== null;
  const add = () => {
    if (!inbox || blocked) return;
    sync.addTask(inbox.id, title);
    setTitle("");
    setAdded(title.trim());
  };
  const said = !inbox
    ? "Waiting for the household's spaces…"
    : added !== null
      ? `Added “${added}” to Inbox`
      : "";

  return (
    <Sheet label="Capture" width="capture" onClose={onClose}>
      <SheetBody alone>
        <View style={styles.line}>
          <Field
            label="Title"
            labelHidden
            style={styles.title}
            value={title}
            onChangeText={(text) => {
              setTitle(limitItemTitle(text));
              setAdded(null);
            }}
            onSubmitEditing={add}
            submitBehavior="submit"
            blurOnSubmit={false}
            autoFocus
            placeholder="Capture a task"
          />
          <Button title="Add" look="ink" disabled={blocked} onPress={add} />
          <RoundButton label="Close" picture="close" onPress={onClose} />
        </View>
        <View>
          {said === "" ? (
            <Text style={text.detail}>Goes to your Inbox · Return adds it and clears the line</Text>
          ) : null}
          <Text style={text.detail} role="status" accessibilityLiveRegion="polite">
            {said}
          </Text>
        </View>
      </SheetBody>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: spacing.medium },
  title: { flex: 1, minWidth: 0 },
});
