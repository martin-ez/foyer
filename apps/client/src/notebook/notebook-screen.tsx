import { itemPageId, limitItemTitle } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useRef, useState } from "react";
import { Button, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { keepLastSpace, readLastSpace } from "../calendar/last-space";
import { localToday } from "../page/calendar-date";
import { describePage, type OpenPage } from "../page/open-page";
import { PageView } from "../page/page-view";
import { Bar, TitleBar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { Checkbox } from "../tasks/checkbox";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { DeleteTask, NoteNesting } from "../tasks/task-nesting";
import { type NotePage, newNoteTitle, notebookPages } from "./notes";

/** The Notebook: the pages of every note the member sees, in spaces that aren't archived, or of one
 *  space's notes in its own notebook, flipped through page by page, the notes in the order they
 *  were made. It opens on the newest note, or on `openNoteId` when given, which it reports with
 *  `onOpened`. Notes are made, renamed, given pages, nested, moved and deleted here. */
export function NotebookScreen({
  openNoteId,
  onOpened,
}: {
  openNoteId?: string;
  onOpened?: () => void;
}) {
  const { state, sync } = useHousehold();
  const [notebook, setNotebook] = useState<string | null>(null);
  const [shownPageId, setShownPageId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"notebooks" | "note" | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const space = state.spaces.find(({ id }) => id === notebook);
  const spaceIds = new Set(space ? [space.id] : state.spaces.map(({ id }) => id));
  const pages = notebookPages(state, spaceIds);
  const newestNote = [...pages].reverse().find(({ number }) => number === 1);
  const shown = pages.find(({ pageId }) => pageId === shownPageId) ?? newestNote;
  const note = shown && state.items.get(shown.noteId);
  const at = shown ? pages.indexOf(shown) : -1;
  const openItem = openItemId === null ? undefined : state.items.get(openItemId);

  const showNote = (noteId: string) => {
    const opened = state.items.get(noteId);
    if (opened && space && opened.spaceId !== space.id) setNotebook(null);
    setShownPageId(itemPageId(noteId));
    setOpenItemId(null);
  };
  const open = (itemId: string) => {
    if (state.items.get(itemId)?.kind === ItemKind.NOTE) showNote(itemId);
    else setOpenItemId(itemId);
  };
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (opened.current === openNoteId) return;
    opened.current = openNoteId;
    if (!openNoteId) return;
    showNote(openNoteId);
    onOpened?.();
  });

  return (
    <View style={styles.fill}>
      <TitleBar
        title={space ? `${nameOf(space)} notebook` : "Notebook"}
        after={
          <Button
            title={panel === "notebooks" ? "Hide notebooks" : "Notebooks"}
            onPress={() => setPanel(panel === "notebooks" ? null : "notebooks")}
          />
        }
      >
        <Button
          title="Previous page"
          disabled={at <= 0}
          onPress={() => setShownPageId(pages[at - 1]?.pageId ?? null)}
        />
        <Button
          title="Next page"
          disabled={at < 0 || at >= pages.length - 1}
          onPress={() => setShownPageId(pages[at + 1]?.pageId ?? null)}
        />
      </TitleBar>
      {panel === "notebooks" ? (
        <NotebookPicker
          spaces={state.spaces}
          chosen={space?.id ?? null}
          onChoose={(spaceId) => {
            setNotebook(spaceId);
            setShownPageId(null);
            setPanel(null);
          }}
        />
      ) : null}
      <NewNoteBar
        key={space?.id ?? "all"}
        space={space}
        spaces={state.spaces}
        sync={sync}
        onAdded={showNote}
      />
      {openItem?.kind === ItemKind.TASK ? (
        <TaskEditor
          key={openItem.id}
          task={openItem}
          done={doneTasks(state.items, state.completions.values()).has(openItem.id)}
          state={state}
          sync={sync}
          onOpenTask={open}
          onClose={() => setOpenItemId(null)}
        />
      ) : openItem?.kind === ItemKind.EVENT ? (
        <EventEditor
          key={openItem.id}
          event={openItem}
          spaces={spacesWithCalendar(state.spaces)}
          onOpenTask={open}
          onClose={() => setOpenItemId(null)}
        />
      ) : null}
      {shown && note ? (
        <>
          <NoteBar
            key={note.id}
            note={note}
            page={shown}
            state={state}
            sync={sync}
            detailsShown={panel === "note"}
            onToggleDetails={() => setPanel(panel === "note" ? null : "note")}
            onShowPage={setShownPageId}
            onPageDeleted={() => setShownPageId(pages[at - 1]?.pageId ?? null)}
          />
          {panel === "note" ? (
            <NoteDetails
              note={note}
              state={state}
              sync={sync}
              onOpenItem={open}
              onDeleted={() => {
                setShownPageId(null);
                setPanel(null);
              }}
            />
          ) : null}
          <View style={styles.fill}>
            <PageView page={openPageOf(shown)} onOpenItem={open} />
          </View>
        </>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.line}>
            {space ? `No notes in ${nameOf(space)} yet.` : "No notes yet."}
          </Text>
        </View>
      )}
    </View>
  );
}

function openPageOf({ noteId, pageId, number }: NotePage): OpenPage {
  return pageId === itemPageId(noteId)
    ? { kind: "item", itemId: noteId, number }
    : { kind: "item", itemId: noteId, pageId, number };
}

/** Choosing a notebook: every note, or one space's. */
function NotebookPicker({
  spaces,
  chosen,
  onChoose,
}: {
  spaces: readonly Space[];
  chosen: string | null;
  onChoose: (spaceId: string | null) => void;
}) {
  return (
    <Bar>
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Notebook">
        <Checkbox checked={chosen === null} label="All notes" onChange={() => onChoose(null)}>
          <Text style={styles.line}>All notes</Text>
        </Checkbox>
        {spaces.map((space) => (
          <Checkbox
            key={space.id}
            checked={chosen === space.id}
            label={`${nameOf(space)} notebook`}
            onChange={() => onChoose(space.id)}
          >
            <Text style={styles.line}>{nameOf(space)}</Text>
          </Checkbox>
        ))}
      </View>
    </Bar>
  );
}

/** Making a note: in the space whose notebook this is, or, in the whole Notebook, in the space last
 *  picked there on this device. */
function NewNoteBar({
  space,
  spaces,
  sync,
  onAdded,
}: {
  space: Space | undefined;
  spaces: readonly Space[];
  sync: HouseholdSync;
  onAdded: (noteId: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    readLastSpace("notebook").then((spaceId) => {
      if (current) setLast(spaceId);
    });
    return () => {
      current = false;
    };
  }, []);
  const spaceId =
    space?.id ??
    [picked, last].find((id) => spaces.some((each) => each.id === id)) ??
    spaces[0]?.id ??
    null;
  const pick = (id: string) => {
    setPicked(id);
    void keepLastSpace("notebook", id);
  };
  const add = () => {
    if (spaceId === null) return;
    onAdded(sync.addNote(spaceId, newNoteTitle(localToday())));
  };

  return (
    <Bar>
      <Button title="New note" disabled={spaceId === null} onPress={add} />
      {space ? null : (
        <View
          style={styles.choices}
          accessibilityRole="radiogroup"
          accessibilityLabel="New notes go in"
        >
          <Text style={styles.line}>New notes go in</Text>
          {spaces.map((each) => (
            <Checkbox
              key={each.id}
              checked={each.id === spaceId}
              label={`New notes in ${nameOf(each)}`}
              onChange={() => pick(each.id)}
            >
              <Text style={styles.line}>{nameOf(each)}</Text>
            </Checkbox>
          ))}
        </View>
      )}
    </Bar>
  );
}

/** The note on the page shown: its title, to rename it, which page this is, and ways to add a page
 *  after its last, to delete this page when it was added to the note, asking first when something
 *  is on it, and to show more about the note. */
function NoteBar({
  note,
  page,
  state,
  sync,
  detailsShown,
  onToggleDetails,
  onShowPage,
  onPageDeleted,
}: {
  note: Item;
  page: NotePage;
  state: SyncState;
  sync: HouseholdSync;
  detailsShown: boolean;
  onToggleDetails: () => void;
  onShowPage: (pageId: string) => void;
  onPageDeleted: () => void;
}) {
  const [title, setTitle] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const shownTitle = title ?? note.title;
  const problem = sync.titleProblem(shownTitle);
  const changed = shownTitle.trim() !== note.title;
  const rename = () => {
    if (problem || !changed) return;
    sync.setTitle(note.id, shownTitle);
    setTitle(null);
  };
  const added = page.number > 1;
  const deletePage = () => {
    sync.deleteNotePage(page.pageId);
    setAsking(false);
    onPageDeleted();
  };

  return (
    <Bar>
      <TextInput
        style={[styles.input, styles.grow]}
        value={shownTitle}
        onChangeText={(text) => setTitle(limitItemTitle(text))}
        onSubmitEditing={rename}
        accessibilityLabel="Note title"
      />
      <Button title="Rename" disabled={!changed || problem !== null} onPress={rename} />
      <Text style={styles.line}>{describePage(openPageOf(page), state)}</Text>
      <Button title="Add page" onPress={() => onShowPage(sync.addNotePage(note.id))} />
      {!added ? null : asking ? (
        <>
          <Text style={styles.line}>Delete this page and what's on it?</Text>
          <Button title="Delete it" onPress={deletePage} />
          <Button title="Keep it" onPress={() => setAsking(false)} />
        </>
      ) : (
        <Button
          title="Delete page"
          onPress={() => (hasSomethingOn(page.pageId, state) ? setAsking(true) : deletePage())}
        />
      )}
      <Button title={detailsShown ? "Hide note" : "About this note"} onPress={onToggleDetails} />
    </Bar>
  );
}

function hasSomethingOn(pageId: string, state: SyncState): boolean {
  const on = (things: Iterable<{ pageId: string }>) =>
    [...things].some((thing) => thing.pageId === pageId);
  return on(state.strokes.values()) || on(state.textGroups.values()) || on(state.stickers.values());
}

/** More about a note: where it sits among other items, the spaces it can move to, and deleting it
 *  after asking. */
function NoteDetails({
  note,
  state,
  sync,
  onOpenItem,
  onDeleted,
}: {
  note: Item;
  state: SyncState;
  sync: HouseholdSync;
  onOpenItem: (itemId: string) => void;
  onDeleted: () => void;
}) {
  const others = state.spaces.filter(({ id }) => id !== note.spaceId);
  const here = state.spaces.find(({ id }) => id === note.spaceId);
  return (
    <ScrollView style={styles.details} contentContainerStyle={styles.form}>
      <Text style={styles.line}>In {here ? nameOf(here) : "a space"}</Text>
      <NoteNesting note={note} state={state} sync={sync} onOpenItem={onOpenItem} />
      {others.length > 0 ? (
        <View style={styles.row}>
          <Text style={styles.line}>Move to</Text>
          {others.map((space) => (
            <Button
              key={space.id}
              title={nameOf(space)}
              accessibilityLabel={`Move to ${nameOf(space)}`}
              onPress={() => sync.moveNote(note.id, space.id)}
            />
          ))}
        </View>
      ) : null}
      <DeleteTask task={note} state={state} sync={sync} onDeleted={onDeleted} />
    </ScrollView>
  );
}

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: { fontSize: 12, color: "#6b6459" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  choices: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    flexBasis: "100%",
    minWidth: 0,
  },
  grow: { flex: 1, minWidth: 120 },
  input: { borderColor: "#d8d2c4", borderWidth: 1, paddingHorizontal: 6, paddingVertical: 4 },
  details: {
    maxHeight: 240,
    backgroundColor: "#fffdf8",
    borderBottomColor: "#d8d2c4",
    borderBottomWidth: 1,
  },
  form: { gap: 8, padding: 12 },
});
