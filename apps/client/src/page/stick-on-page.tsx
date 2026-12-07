import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { text } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { Bar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import { archivedSpaceOf, type SyncState } from "../sync/household-sync";
import { KindMark, SecondLine } from "../tasks/list-row";
import { rowDetails } from "../tasks/row-details";
import { localToday } from "./calendar-date";
import { referencesOn, stickable } from "./references";

/** A button above a free page, `children`, that opens a sheet to find a task, event or note the
 *  member sees and stick it there as a reference, and to take off the references on the page,
 *  which never changes their items. `beside` are other controls for the page, in the same row. */
export function StickOnPage({
  pageId,
  itemId,
  beside,
  children,
}: {
  pageId: string;
  itemId: string;
  beside?: ReactNode;
  children: ReactNode;
}) {
  const { state, sync } = useHousehold();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const spaceId = state.items.get(itemId)?.spaceId ?? sync.freshNoteOf(itemId)?.spaceId;
  const matches = stickable(search, { pageId, itemId }, state);
  const references = referencesOn(pageId, state.stickers.values(), state.items);
  const today = localToday();
  const elsewhere = (item: Item) => (item.spaceId === spaceId ? undefined : spaceOf(state, item));
  const close = () => setOpen(false);

  return (
    <>
      <Bar oneLine>
        <Button title="Stick something here" onPress={() => setOpen(true)} />
        {beside}
      </Bar>
      <View style={styles.fill}>{children}</View>
      {open ? (
        <Sheet label="Stick on this page" onClose={close}>
          <SheetHeading title="Stick on this page" label onClose={close} />
          <SheetBody>
            <Field
              label="Find something to stick here"
              labelHidden
              value={search}
              onChangeText={setSearch}
              placeholder="Find a task, event or note"
            />
            {matches.length > 0 ? (
              <View>
                {matches.map((item) => {
                  const space = elsewhere(item);
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Stick ${kindName(item)} “${item.title}”${space ? ` in ${spaceName(space)}` : ""}`}
                      onPress={() => sync.stickOnPage(pageId, item.id)}
                      style={styles.item}
                    >
                      <ItemLines item={item} space={space} today={today} />
                    </Pressable>
                  );
                })}
              </View>
            ) : search.trim() !== "" ? (
              <Text style={text.detail}>Nothing else to stick matches “{search.trim()}”.</Text>
            ) : null}
            <Text style={text.label}>
              {references.length === 0 ? "Nothing is stuck on this page." : "Stuck on this page"}
            </Text>
            <View accessibilityRole="list" accessibilityLabel="Stuck on this page">
              {references.map(({ sticker, item }) => (
                <View key={sticker.id} role="listitem" style={styles.item}>
                  <ItemLines item={item} space={elsewhere(item)} today={today} />
                  <Button
                    title="Take off"
                    accessibilityLabel={`Take off “${item.title}”`}
                    disabled={archivedSpaceOf(state, item) !== undefined}
                    onPress={() => sync.takeOffPage(sticker.id)}
                  />
                </View>
              ))}
            </View>
          </SheetBody>
        </Sheet>
      ) : null}
    </>
  );
}

function ItemLines({ item, space, today }: { item: Item; space?: Space; today: string }) {
  return (
    <>
      <KindMark kind={item.kind} />
      <View style={styles.lines}>
        <Text style={text.entry}>{item.title}</Text>
        <SecondLine space={space} details={rowDetails(item, { today })} />
      </View>
    </>
  );
}

function kindName(item: Item): string {
  if (item.kind === ItemKind.EVENT) return "event";
  return item.kind === ItemKind.NOTE ? "note" : "task";
}

function spaceOf(state: SyncState, item: Item): Space | undefined {
  return [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === item.spaceId);
}

function spaceName(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    minHeight: sizes.touchTarget,
    paddingVertical: spacing.extraSmall,
  },
  lines: { flex: 1 },
});
