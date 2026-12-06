import type { SpaceColour } from "@foyer/shared";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { describeSpaceCalendar, shareReminder } from "../calendar/google-calendar";
import { Button } from "../design/buttons";
import { sheet, text } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import { RenameSpace } from "../spaces/rename-space";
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
 *  one's Google calendar stands, and ways to open their first page, to rename, change the colour
 *  of and archive them. */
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
      <ScrollView style={styles.scroll} contentContainerStyle={styles.sections}>
        <View>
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
        </View>
        <View style={styles.row} accessibilityRole="list" accessibilityLabel="Household">
          <Text style={styles.line}>Household:</Text>
          {state.members.map((member) => (
            <View key={member.id} style={styles.member}>
              <Chip memberId={member.id} members={state.members} />
              <Text style={styles.line}>{member.name}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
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
  const [renaming, setRenaming] = useState(false);
  const [choosingColour, setChoosingColour] = useState(false);

  if (renaming) {
    return (
      <RenameSpace
        name={space.name}
        problemWith={problemWith}
        onRename={onRename}
        onDone={() => setRenaming(false)}
      />
    );
  }
  const name = space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
  return (
    <View>
      <View style={styles.row}>
        <View style={styles.nameCell}>
          <SpaceName space={space} style={styles.name} />
        </View>
        <Text style={styles.line}>{kindLabels[space.kind]}</Text>
        <Button title="Open" accessibilityLabel={`Open ${name}`} onPress={onOpen} />
        {space.kind === SpaceKind.INBOX ? null : (
          <>
            <Button
              title="Rename"
              accessibilityLabel={`Rename ${space.name}`}
              onPress={() => setRenaming(true)}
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
          aria-checked={colour === chosen}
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
  line: text.detail,
  scroll: { flexGrow: 0, flexShrink: 1 },
  sections: { gap: spacing.small },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    paddingVertical: spacing.extraSmall,
  },
  member: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
  nameCell: { flexGrow: 1 },
  name: text.entry,
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.medium,
    paddingVertical: spacing.small,
  },
  swatch: { width: sizes.mark.medium, height: sizes.mark.medium, borderRadius: radii.sticker },
  chosenSwatch: { borderWidth: lines.stroke, borderColor: colours.black },
});
