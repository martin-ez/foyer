import { limitSpaceName, type SpaceColour } from "@foyer/shared";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { describeSpaceCalendar, shareReminder } from "../calendar/google-calendar";
import { Button } from "../design/buttons";
import { field, sheet, text, textState } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import { colourChoices, spaceTabColour } from "../spaces/space-colours";
import { SpaceName } from "../spaces/space-tab";
import type { HouseholdSync, SyncState } from "./household-sync";

const kindLabels: Record<SpaceKind, string> = {
  [SpaceKind.UNSPECIFIED]: "",
  [SpaceKind.INBOX]: "Inbox",
  [SpaceKind.PERSONAL]: "Personal",
  [SpaceKind.SHARED]: "Shared",
};

/** The spaces the signed-in member `memberId` sees, each beside its colour's tab, with where each
 *  one's Google calendar stands, and ways to open their first page, to create, rename, change the
 *  colour of and archive them, and to restore the archived ones. */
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
            onColour={(colour) => sync.setSpaceColour(space.id, colour)}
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
                <View style={styles.grow}>
                  <SpaceName space={space} style={styles.name} />
                </View>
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
      <View style={styles.row} accessibilityRole="list" accessibilityLabel="Household">
        <Text style={styles.line}>Household:</Text>
        {state.members.map((member) => (
          <View key={member.id} style={styles.member}>
            <Chip memberId={member.id} members={state.members} />
            <Text style={styles.line}>{member.name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function SpaceRow({
  space,
  calendar,
  reminder,
  problemWith,
  onRename,
  onColour,
  onArchive,
  onOpen,
}: {
  space: Space;
  calendar: string | null;
  reminder: string | null;
  problemWith: (name: string) => string | null;
  onRename: (name: string) => void;
  onColour: (colour: SpaceColour) => void;
  onArchive: () => void;
  onOpen: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [choosingColour, setChoosingColour] = useState(false);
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
          <Button title="Save" look="ink" disabled={problem !== null} onPress={save} />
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
        <View style={styles.grow}>
          <SpaceName space={space} style={styles.name} />
        </View>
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
              title="Colour"
              accessibilityLabel={`Change ${space.name}'s colour`}
              onPress={() => setChoosingColour(!choosingColour)}
            />
            <Button
              title="Archive"
              accessibilityLabel={`Archive ${space.name}`}
              onPress={onArchive}
            />
          </>
        )}
      </View>
      {choosingColour ? (
        <ColourChoices
          spaceName={space.name}
          chosen={space.colour}
          onChoose={(colour) => {
            if (colour !== space.colour) onColour(colour);
            setChoosingColour(false);
          }}
        />
      ) : null}
      {calendar ? <Text style={styles.line}>{calendar}</Text> : null}
      {reminder ? <Text style={styles.line}>{reminder}</Text> : null}
    </View>
  );
}

/** The colours a space can take, each a swatch named for screen readers, the space's own marked
 *  as chosen. */
function ColourChoices({
  spaceName,
  chosen,
  onChoose,
}: {
  spaceName: string;
  chosen: string;
  onChoose: (colour: SpaceColour) => void;
}) {
  return (
    <View
      style={styles.swatches}
      accessibilityRole="radiogroup"
      aria-label={`${spaceName}'s colour`}
    >
      {colourChoices.map(({ colour, name }) => (
        <Pressable
          key={colour}
          accessibilityRole="radio"
          accessibilityLabel={name}
          accessibilityState={{ checked: colour === chosen }}
          hitSlop={(sizes.touchTarget - sizes.mark.medium) / 2}
          onPress={() => onChoose(colour)}
          style={[
            styles.swatch,
            { backgroundColor: spaceTabColour(colour) },
            colour === chosen && styles.chosenSwatch,
          ]}
        />
      ))}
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
    ...sheet,
    position: "absolute",
    top: spacing.small,
    left: spacing.medium,
    width: sizes.panel,
    maxHeight: "80%",
    gap: spacing.small,
    padding: spacing.medium,
  },
  heading: text.heading,
  subheading: text.heading,
  archived: { gap: spacing.extraSmall, paddingTop: spacing.small },
  line: text.detail,
  problem: { ...text.detail, ...textState.alert },
  list: { flexGrow: 0 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    paddingVertical: spacing.extraSmall,
  },
  member: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
  grow: { flex: 1 },
  name: text.entry,
  newSpace: { gap: spacing.extraSmall },
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.large,
    paddingVertical: spacing.small,
    paddingHorizontal: spacing.small,
  },
  swatch: { width: sizes.mark.medium, height: sizes.mark.medium, borderRadius: radii.sticker },
  chosenSwatch: { borderWidth: lines.stroke, borderColor: colours.black },
  input: field,
});
