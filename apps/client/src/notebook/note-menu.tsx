import { limitItemTitle } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { MenuItem, MenuItems, MenuPanel, TitleMenu } from "../design/menu";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { useHousehold } from "../shell/household";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { DeleteQuestion, NoteNesting } from "../tasks/task-nesting";
import { titleOf } from "./notes";
import type { Notebook } from "./use-notebook";

type Opened = "closed" | "open" | "renaming" | "moving" | "nesting" | "deleting-page" | "deleting";

/** The menu of the note a `notebook` shows: to rename the note, move it to another space, put it
 *  under another item, or delete it or a page added to it, and `withAddPage`, to add a page, as on
 *  a phone, which has no room for Add page. It's off on the fresh page, which isn't a note yet. */
export function NoteMenu({
  notebook,
  withAddPage = false,
}: {
  notebook: Notebook;
  withAddPage?: boolean;
}) {
  const { state, sync } = useHousehold();
  const [opened, setOpened] = useState<Opened>("closed");
  const shown = notebook.shown;
  const [menuFor, setMenuFor] = useState(shown?.page.pageId);
  if (shown?.page.pageId !== menuFor) {
    setMenuFor(shown?.page.pageId);
    setOpened("closed");
  }
  const close = () => setOpened("closed");
  const label = `This note: ${withAddPage ? "add a page, " : ""}rename, move, put under another item or delete`;

  return (
    <>
      <TitleMenu
        label={label}
        open={opened !== "closed" && opened !== "deleting"}
        disabled={!shown}
        onToggle={() => setOpened(opened === "closed" ? "open" : "closed")}
      >
        {!shown ? null : opened === "open" ? (
          <MenuItems>
            {withAddPage ? (
              <MenuItem
                title="Add a page"
                onPress={() => {
                  close();
                  notebook.addPage();
                }}
              />
            ) : null}
            <MenuItem title="Rename" onPress={() => setOpened("renaming")} />
            {otherSpaces(shown.note, state).length > 0 ? (
              <MenuItem title="Move to another space" onPress={() => setOpened("moving")} />
            ) : null}
            <MenuItem title="Put under another item" onPress={() => setOpened("nesting")} />
            {shown.page.number > 1 ? (
              <MenuItem
                title="Delete this page"
                onPress={() => {
                  if (hasSomethingOn(shown.page.pageId, state)) setOpened("deleting-page");
                  else {
                    close();
                    notebook.deletePage();
                  }
                }}
              />
            ) : null}
            <MenuItem title="Delete note" onPress={() => setOpened("deleting")} />
          </MenuItems>
        ) : opened === "renaming" ? (
          <MenuPanel>
            <RenameNote note={shown.note} sync={sync} onDone={close} />
          </MenuPanel>
        ) : opened === "moving" ? (
          <MenuPanel heading="Move to another space">
            <View style={styles.row}>
              {otherSpaces(shown.note, state).map((space) => (
                <Button
                  key={space.id}
                  title={space.name}
                  accessibilityLabel={`Move to ${space.name}`}
                  onPress={() => {
                    sync.moveNote(shown.note.id, space.id);
                    close();
                    notebook.leaveNote();
                  }}
                />
              ))}
            </View>
          </MenuPanel>
        ) : opened === "nesting" ? (
          <MenuPanel heading="Put under another item">
            <NoteNesting
              note={shown.note}
              state={state}
              sync={sync}
              onOpenItem={notebook.openItem}
            />
          </MenuPanel>
        ) : opened === "deleting-page" ? (
          <MenuPanel>
            <Text style={text.message}>Delete this page and what's on it?</Text>
            <View style={styles.row}>
              <Button
                title="Delete it"
                look="ink"
                onPress={() => {
                  close();
                  notebook.deletePage();
                }}
              />
              <Button title="Keep it" onPress={close} />
            </View>
          </MenuPanel>
        ) : null}
      </TitleMenu>
      {shown && opened === "deleting" ? (
        <DeleteQuestion
          task={shown.note}
          state={state}
          sync={sync}
          onDeleted={() => {
            close();
            notebook.leaveNote();
          }}
          onKept={close}
        />
      ) : null}
    </>
  );
}

function RenameNote({
  note,
  sync,
  onDone,
}: {
  note: Item;
  sync: Pick<HouseholdSync, "titleProblem" | "setTitle">;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(note.title);
  const problem = sync.titleProblem(draft, ItemKind.NOTE);
  const save = () => {
    if (problem) return;
    if (draft.trim() !== note.title) sync.setTitle(note.id, draft);
    onDone();
  };
  return (
    <View style={styles.rename}>
      <Field
        label="Note title"
        value={draft}
        onChangeText={(text) => setDraft(limitItemTitle(text))}
        placeholder={titleOf({ ...note, title: "" })}
        onSubmitEditing={save}
        problem={problem}
        autoFocus
      />
      <View style={styles.row}>
        <Button title="Save" look="ink" disabled={problem !== null} onPress={save} />
        <Button title="Cancel" onPress={onDone} />
      </View>
    </View>
  );
}

function otherSpaces(note: Item, state: SyncState): { id: string; name: string }[] {
  return state.spaces
    .filter(({ id }) => id !== note.spaceId)
    .map((space) => ({
      id: space.id,
      name: space.kind === SpaceKind.INBOX ? "Inbox" : space.name,
    }));
}

function hasSomethingOn(pageId: string, state: SyncState): boolean {
  const on = (things: Iterable<{ pageId: string }>) =>
    [...things].some((thing) => thing.pageId === pageId);
  return on(state.strokes.values()) || on(state.textGroups.values()) || on(state.stickers.values());
}

const styles = StyleSheet.create({
  rename: { gap: spacing.small, paddingVertical: spacing.extraSmall },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
});
