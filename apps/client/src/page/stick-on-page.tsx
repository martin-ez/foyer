import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ReactNode, useState } from "react";
import { Button, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { field, printed, stuck } from "../design/styles";
import { colours } from "../design/tokens";
import { Bar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import { archivedSpaceOf, type SyncState } from "../sync/household-sync";
import { referencesOn, stickable } from "./references";

/** A button above a free page, `children`, that opens a panel over it, to find a task, event or
 *  note the member sees and stick it there as a reference, and to take off the references on the
 *  page, which never changes their items. */
export function StickOnPage({
  pageId,
  itemId,
  children,
}: {
  pageId: string;
  itemId: string;
  children: ReactNode;
}) {
  const { state, sync } = useHousehold();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const pageItem = state.items.get(itemId);
  const matches = stickable(search, { pageId, itemId }, state);
  const references = referencesOn(pageId, state.stickers.values(), state.items);
  const elsewhere = (item: Item) =>
    item.spaceId === pageItem?.spaceId ? "" : ` in ${spaceName(state, item.spaceId)}`;

  return (
    <>
      <Bar>
        <Button
          title={open ? "Done sticking" : "Stick something here"}
          onPress={() => setOpen(!open)}
        />
      </Bar>
      <View style={styles.fill}>
        {children}
        {open ? (
          <ScrollView style={styles.panel} contentContainerStyle={styles.form}>
            <TextInput
              style={styles.input}
              value={search}
              onChangeText={setSearch}
              placeholder="Find a task, event or note"
              accessibilityLabel="Find something to stick here"
            />
            {matches.map((item) => (
              <Button
                key={item.id}
                title={`Stick ${kindName(item)} “${item.title}”${elsewhere(item)}`}
                onPress={() => sync.stickOnPage(pageId, item.id)}
              />
            ))}
            {search.trim() !== "" && matches.length === 0 ? (
              <Text style={styles.line}>Nothing else to stick matches “{search.trim()}”.</Text>
            ) : null}
            <Text style={styles.line}>
              {references.length === 0 ? "Nothing is stuck on this page." : "Stuck on this page"}
            </Text>
            <View
              style={styles.list}
              accessibilityRole="list"
              accessibilityLabel="Stuck on this page"
            >
              {references.map(({ sticker, item }) => (
                <View key={sticker.id} style={styles.row}>
                  <Text style={styles.line}>
                    {capitalized(kindName(item))}: {item.title}
                    {elsewhere(item)}
                  </Text>
                  <Button
                    title="Take off"
                    accessibilityLabel={`Take off “${item.title}”`}
                    disabled={archivedSpaceOf(state, item) !== undefined}
                    onPress={() => sync.takeOffPage(sticker.id)}
                  />
                </View>
              ))}
            </View>
          </ScrollView>
        ) : null}
      </View>
    </>
  );
}

function kindName(item: Item): string {
  if (item.kind === ItemKind.EVENT) return "event";
  return item.kind === ItemKind.NOTE ? "note" : "task";
}

function capitalized(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function spaceName(state: SyncState, spaceId: string): string {
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === spaceId);
  if (!space) return "another space";
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: {
    position: "absolute",
    top: 8,
    left: 12,
    width: 320,
    maxWidth: "90%",
    maxHeight: "80%",
    backgroundColor: colours.sticker,
    borderRadius: 3,
    ...stuck,
  },
  form: { gap: 8, padding: 12 },
  input: {
    ...field,
    borderColor: colours.rule,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  list: { gap: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  line: { ...printed.regular, fontSize: 12, color: colours.label },
});
