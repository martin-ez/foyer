import { limitSpaceName } from "@foyer/shared";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "../design/buttons";
import { field, sheet, text, textState } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { SpaceName } from "../spaces/space-tab";

/** Asks for a new space's name and whether it's shared or personal, then makes it with
 *  `onCreate`, unless `problemWith` finds a problem with the name, which it says under it. */
export function NewSpaceSheet({
  problemWith,
  onCreate,
  onCancel,
}: {
  problemWith: (name: string) => string | null;
  onCreate: (kind: SpaceKind.PERSONAL | SpaceKind.SHARED, name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const problem = name.trim() === "" ? null : problemWith(name);
  const blocked = problemWith(name) !== null;
  return (
    <View style={styles.sheet} role="dialog" aria-label="New space">
      <View style={styles.entries}>
        <Text style={styles.heading} accessibilityRole="header">
          New space
        </Text>
        <TextInput
          style={styles.input}
          value={name}
          autoFocus
          onChangeText={(typed) => setName(limitSpaceName(typed))}
          placeholder="New space's name"
          accessibilityLabel="New space's name"
        />
        {problem ? <Text style={styles.problem}>{problem}</Text> : null}
        <View style={styles.row}>
          <Button
            title="Create shared"
            disabled={blocked}
            onPress={() => onCreate(SpaceKind.SHARED, name)}
          />
          <Button
            title="Create personal"
            disabled={blocked}
            onPress={() => onCreate(SpaceKind.PERSONAL, name)}
          />
          <Button title="Cancel" onPress={onCancel} />
        </View>
      </View>
    </View>
  );
}

/** The archived spaces, each to open, read-only, or to restore. */
export function ArchivedSheet({
  spaces,
  onOpen,
  onRestore,
}: {
  spaces: readonly Space[];
  onOpen: (spaceId: string) => void;
  onRestore: (spaceId: string) => void;
}) {
  return (
    <View style={styles.sheet} role="dialog" aria-label="Archived spaces">
      <ScrollView contentContainerStyle={styles.entries}>
        <Text style={styles.heading} accessibilityRole="header">
          Archived spaces
        </Text>
        {spaces.length === 0 ? <Text style={styles.line}>No archived spaces</Text> : null}
        <View accessibilityRole="list" accessibilityLabel="Archived spaces">
          {spaces.map((space) => (
            <View key={space.id} style={styles.row}>
              <View style={styles.name}>
                <SpaceName space={space} style={styles.entry} />
              </View>
              <Button
                title="Open"
                accessibilityLabel={`Open ${space.name}`}
                onPress={() => onOpen(space.id)}
              />
              <Button
                title="Restore"
                accessibilityLabel={`Restore ${space.name}`}
                onPress={() => onRestore(space.id)}
              />
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { ...sheet, width: sizes.panel, maxWidth: "100%", maxHeight: "100%", flexShrink: 1 },
  entries: { gap: spacing.small, padding: spacing.medium },
  heading: text.heading,
  input: field,
  problem: { ...text.detail, ...textState.alert },
  line: text.detail,
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    paddingVertical: spacing.extraSmall,
  },
  name: { flexGrow: 1 },
  entry: text.entry,
});
