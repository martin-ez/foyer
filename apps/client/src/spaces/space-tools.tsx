import type { SpaceColour } from "@foyer/shared";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { describeSpaceCalendar } from "../calendar/google-calendar";
import { MenuItem, MenuItems, MenuPanel, MenuSwitch, TitleMenu } from "../design/menu";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import type { HouseholdSync } from "../sync/household-sync";
import { RenameSpace } from "./rename-space";
import { colourChoices, spaceTabColour } from "./space-colours";
import { describeChips, whoSees } from "./who-sees";

/** The chips of whoever sees a space, beside its title, laid over each other and named together
 *  for screen readers. The Inbox has none. */
export function SpaceChips({
  space,
  members,
}: {
  space: Space;
  members: readonly { id: string; name: string }[];
}) {
  if (space.kind === SpaceKind.INBOX) return null;
  const seers = whoSees(space, members);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={describeChips(seers.map(({ name }) => name))}
      style={styles.chips}
    >
      {seers.map((member, index) => (
        <View key={member.id} style={index > 0 ? styles.over : null}>
          <Chip memberId={member.id} members={members} inTitle />
        </View>
      ))}
    </View>
  );
}

/** A space's menu at the end of its title row: rename it, change its colour, show its done tasks
 *  or archive it, saying who it's for and where its Google calendar stands for `memberId`. The
 *  Budget space's only changes its colour, and the Inbox has none. */
export function SpaceMenu({
  space,
  memberId,
  members,
  sync,
}: {
  space: Space;
  memberId: string;
  members: readonly Member[];
  sync: Pick<
    HouseholdSync,
    "nameProblem" | "renameSpace" | "setSpaceColour" | "setSpaceShowDone" | "archiveSpace"
  >;
}) {
  const [menu, setMenu] = useState<"closed" | "open" | "renaming" | "colouring">("closed");
  if (space.kind === SpaceKind.INBOX) return null;
  const close = () => setMenu("closed");
  const budget = space.kind === SpaceKind.BUDGET;
  const everyone = space.kind === SpaceKind.SHARED || budget;

  return (
    <TitleMenu
      label={
        budget
          ? "This space: change its colour"
          : "This space: rename, change its colour, show its done tasks or archive"
      }
      open={menu !== "closed"}
      onToggle={() => setMenu(menu === "closed" ? "open" : "closed")}
    >
      {menu === "open" ? (
        <MenuItems
          heading={everyone ? `${space.name} · for everyone in it` : undefined}
          note={describeSpaceCalendar(space, memberId, members) ?? undefined}
        >
          {budget ? null : <MenuItem title="Rename" onPress={() => setMenu("renaming")} />}
          <MenuItem title="Change colour" onPress={() => setMenu("colouring")} />
          {budget ? null : (
            <>
              <MenuSwitch
                title="Show done tasks"
                on={space.showDone}
                onPress={() => sync.setSpaceShowDone(space.id, !space.showDone)}
              />
              <MenuItem
                title="Archive"
                onPress={() => {
                  close();
                  sync.archiveSpace(space.id);
                }}
              />
            </>
          )}
        </MenuItems>
      ) : menu === "renaming" ? (
        <MenuPanel>
          <RenameSpace
            name={space.name}
            problemWith={(name) => sync.nameProblem(name, space.id)}
            onRename={(name) => sync.renameSpace(space.id, name)}
            onDone={close}
          />
        </MenuPanel>
      ) : (
        <MenuPanel heading="Colour">
          <ColourChoices
            spaceName={space.name}
            chosen={space.colour}
            onChoose={(colour) => {
              if (colour !== space.colour) sync.setSpaceColour(space.id, colour);
              close();
            }}
          />
        </MenuPanel>
      )}
    </TitleMenu>
  );
}

/** The colours a space can take, as a row of swatches, `chosen` marked, for `spaceName`. */
export function ColourChoices({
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
  chips: { flexDirection: "row" },
  over: { marginLeft: -sizes.person.titleChip.overlap },
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.medium,
    paddingVertical: spacing.small,
  },
  swatch: { width: sizes.mark.medium, height: sizes.mark.medium, borderRadius: radii.sticker },
  chosenSwatch: { borderWidth: lines.stroke, borderColor: colours.black },
});
