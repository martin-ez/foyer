import { limitSpaceName } from "@foyer/shared";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { Button, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { describeSpaceCalendar, shareReminder } from "../calendar/google-calendar";
import { field, printed, stuck, typed } from "../design/styles";
import { colours } from "../design/tokens";
import type { HouseholdSync, SyncState } from "./household-sync";

const kindLabels: Record<SpaceKind, string> = {
  [SpaceKind.UNSPECIFIED]: "",
  [SpaceKind.INBOX]: "Inbox",
  [SpaceKind.PERSONAL]: "Personal",
  [SpaceKind.SHARED]: "Shared",
};

/** The spaces the signed-in member `memberId` sees, with where each one's Google calendar stands,
 *  and ways to open their first page, to create, rename and archive them, and to restore the
 *  archived ones. */
export function SpacesPanel({
  state,
  sync,
  memberId,
  onOpen,
}: {
  state: SyncState;
  sync: HouseholdSync;
  memberId: string;
  onOpen: (spaceId: string) => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.heading}>Spaces</Text>
      <ScrollView style={styles.list}>
        {state.spaces.map((space) => (
          <SpaceRow
            key={space.id}
            space={space}
            calendar={describeSpaceCalendar(space, memberId, state.members)}
            reminder={shareReminder(space, memberId)}
            problemWith={(name) => sync.nameProblem(name, space.id)}
            onRename={(name) => sync.renameSpace(space.id, name)}
            onArchive={() => sync.archiveSpace(space.id)}
            onOpen={() => onOpen(space.id)}
          />
        ))}
        {state.archivedSpaces.length > 0 ? (
          <View
            style={styles.archived}
            accessibilityRole="list"
            accessibilityLabel="Archived spaces"
          >
            <Text style={styles.subheading} accessibilityRole="header">
              Archived spaces
            </Text>
            {state.archivedSpaces.map((space) => (
              <View key={space.id} style={styles.row}>
                <Text style={[styles.grow, styles.name]}>{space.name}</Text>
                <Text style={styles.line}>{kindLabels[space.kind]}</Text>
                <Button
                  title="Restore"
                  accessibilityLabel={`Restore ${space.name}`}
                  onPress={() => sync.restoreSpace(space.id)}
                />
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <NewSpace
        problemWith={(name) => sync.nameProblem(name)}
        onCreate={(kind, name) => sync.createSpace(kind, name)}
      />
      <Text style={styles.line}>
        Household: {state.members.map((member) => member.name).join(", ")}
      </Text>
    </View>
  );
}

function SpaceRow({
  space,
  calendar,
  reminder,
  problemWith,
  onRename,
  onArchive,
  onOpen,
}: {
  space: Space;
  calendar: string | null;
  reminder: string | null;
  problemWith: (name: string) => string | null;
  onRename: (name: string) => void;
  onArchive: () => void;
  onOpen: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const problem = draft === null ? null : problemWith(draft);
  const save = () => {
    if (draft === null || problem) return;
    if (draft.trim() !== space.name) onRename(draft);
    setDraft(null);
  };

  if (draft !== null) {
    return (
      <View>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, styles.grow]}
            value={draft}
            onChangeText={(text) => setDraft(limitSpaceName(text))}
            onSubmitEditing={save}
            accessibilityLabel={`New name for ${space.name}`}
            autoFocus
          />
          <Button title="Save" disabled={problem !== null} onPress={save} />
          <Button title="Cancel" onPress={() => setDraft(null)} />
        </View>
        {problem ? <Text style={styles.problem}>{problem}</Text> : null}
      </View>
    );
  }
  const name = space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
  return (
    <View>
      <View style={styles.row}>
        <Text style={[styles.grow, styles.name]}>{name}</Text>
        <Text style={styles.line}>{kindLabels[space.kind]}</Text>
        <Button title="Open" accessibilityLabel={`Open ${name}`} onPress={onOpen} />
        {space.kind === SpaceKind.INBOX ? null : (
          <>
            <Button
              title="Rename"
              accessibilityLabel={`Rename ${space.name}`}
              onPress={() => setDraft(space.name)}
            />
            <Button
              title="Archive"
              accessibilityLabel={`Archive ${space.name}`}
              onPress={onArchive}
            />
          </>
        )}
      </View>
      {calendar ? <Text style={styles.line}>{calendar}</Text> : null}
      {reminder ? <Text style={styles.line}>{reminder}</Text> : null}
    </View>
  );
}

function NewSpace({
  problemWith,
  onCreate,
}: {
  problemWith: (name: string) => string | null;
  onCreate: (kind: SpaceKind.PERSONAL | SpaceKind.SHARED, name: string) => void;
}) {
  const [name, setName] = useState("");
  const blocked = problemWith(name) !== null;
  const create = (kind: SpaceKind.PERSONAL | SpaceKind.SHARED) => {
    onCreate(kind, name);
    setName("");
  };

  return (
    <View style={styles.newSpace}>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={(text) => setName(limitSpaceName(text))}
        placeholder="New space's name"
        accessibilityLabel="New space's name"
      />
      <View style={styles.row}>
        <Button title="Create shared" disabled={blocked} onPress={() => create(SpaceKind.SHARED)} />
        <Button
          title="Create personal"
          disabled={blocked}
          onPress={() => create(SpaceKind.PERSONAL)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    top: 8,
    left: 12,
    width: 320,
    maxHeight: "80%",
    gap: 8,
    padding: 12,
    borderRadius: 3,
    backgroundColor: colours.sticker,
    ...stuck,
  },
  heading: { ...printed.semiBold, fontSize: 16, color: colours.strong },
  subheading: { ...printed.semiBold, fontSize: 14, color: colours.strong },
  archived: { gap: 4, paddingTop: 8 },
  line: { ...printed.regular, fontSize: 12, color: colours.label },
  problem: { ...printed.regular, fontSize: 12, color: colours.refused },
  list: { flexGrow: 0 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  grow: { flex: 1 },
  name: { ...typed.regular, fontSize: 15, color: colours.dark },
  newSpace: { gap: 4 },
  input: {
    ...field,
    borderColor: colours.rule,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
});
