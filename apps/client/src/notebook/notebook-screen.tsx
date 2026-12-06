import { itemPageId, limitItemTitle } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { keepLastSpace, readLastSpace } from "../calendar/last-space";
import { Button, RoundButton } from "../design/buttons";
import { band, field, text, useLayout } from "../design/styles";
import { spacing } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import { describePage, type OpenPage, sizeOf } from "../page/open-page";
import { BringListBack } from "../page/page-bar";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import { Bar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import { Arrows, TitleRow } from "../shell/title-row";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { Checkbox } from "../tasks/checkbox";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { DeleteTask, NoteNesting } from "../tasks/task-nesting";
import { type NotePage, newNoteTitle, notebookPages } from "./notes";

/** The Notebook: every note the member sees, or one space's, flipped through page by page from the
 *  notebook of `spaceId`, on the newest note or `openNoteId`, reported with `onOpened`. Notes are
 *  made, renamed, given pages, nested, moved and deleted here, beside the page on a wide screen,
 *  where it can take the whole width; `onHide` adds a button to hide it. */
export function NotebookScreen({
  spaceId,
  openNoteId,
  onOpened,
  onHide,
}: {
  spaceId?: string;
  openNoteId?: string;
  onOpened?: () => void;
  onHide?: () => void;
}) {
  const { state, sync } = useHousehold();
  const [notebook, setNotebook] = useState<string | null>(spaceId ?? null);
  const [shownPageId, setShownPageId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"notebooks" | "note" | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [spread, setSpread] = useState(false);
  const { wide } = useLayout();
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

  const step = (steps: -1 | 1) => setShownPageId(pages[at + steps]?.pageId ?? null);
  const turning = { canGoBack: at > 0, canGoOn: at >= 0 && at < pages.length - 1, onStep: step };
  const where = shown ? `Page ${at + 1} of ${pages.length}` : undefined;
  const spreadNow = wide && spread && shown !== undefined && note !== undefined;

  return (
    <PageBesideList
      kind="notebook"
      title={
        <TitleRow
          title={space ? `${nameOf(space)} notebook` : "Notebook"}
          before={
            spreadNow ? (
              <BringListBack kind="notebook" onPress={() => setSpread(false)} />
            ) : undefined
          }
        >
          {spreadNow ? <Text style={text.subtitle}>{where}</Text> : null}
          {!wide || spreadNow ? <Arrows unit="page" {...turning} /> : null}
          <Button
            title={panel === "notebooks" ? "Hide notebooks" : "Notebooks"}
            onPress={() => setPanel(panel === "notebooks" ? null : "notebooks")}
          />
          {onHide ? <Button title="Hide notebook" onPress={onHide} /> : null}
        </TitleRow>
      }
      list={
        <>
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
            </>
          ) : null}
        </>
      }
      page={shown ? sizeOf(openPageOf(shown), state.pages) : undefined}
      where={where}
      turning={turning}
      spread={spread}
      onSpread={setSpread}
      onTurn={turning.canGoOn ? () => step(1) : undefined}
    >
      {shown && note ? (
        <PageView page={openPageOf(shown)} onOpenItem={open} />
      ) : (
        <View style={styles.empty}>
          <Text style={styles.line}>
            {space ? `No notes in ${nameOf(space)} yet.` : "No notes yet."}
          </Text>
        </View>
      )}
    </PageBesideList>
  );
}

function openPageOf({ noteId, pageId, number }: NotePage): OpenPage {
  return pageId === itemPageId(noteId)
    ? { kind: "item", itemId: noteId, number }
    : { kind: "item", itemId: noteId, pageId, number };
}

function NotebookPicker({
  spaces,
  chosen,
  onChoose,
}: {
  spaces: readonly Space[];
  chosen: string | null;
  onChoose: (spaceId: string | null) => void;
}) {
  const { wide } = useLayout();
  return (
    <Bar oneLine>
      <View
        style={[styles.choices, wide ? styles.ownRow : null]}
        accessibilityRole="radiogroup"
        accessibilityLabel="Notebook"
      >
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

  const { wide } = useLayout();
  return (
    <Bar oneLine>
      <Button title="New note" disabled={spaceId === null} onPress={add} />
      {space ? null : (
        <View
          style={[styles.choices, wide ? styles.ownRow : null]}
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
    <Bar oneLine>
      <TextInput
        style={[styles.input, styles.grow]}
        value={shownTitle}
        onChangeText={(text) => setTitle(limitItemTitle(text))}
        onSubmitEditing={rename}
        accessibilityLabel="Note title"
      />
      <Button title="Rename" disabled={!changed || problem !== null} onPress={rename} />
      <Text style={styles.line}>{describePage(openPageOf(page), state)}</Text>
      <RoundButton
        label="Add a page"
        picture="add"
        onPress={() => onShowPage(sync.addNotePage(note.id))}
      />
      {!added ? null : asking ? (
        <>
          <Text style={styles.line}>Delete this page and what's on it?</Text>
          <Button title="Delete it" look="ink" onPress={deletePage} />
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
  const { wide } = useLayout();
  return (
    <ScrollView
      style={[styles.details, { maxHeight: wide ? 240 : 150 }]}
      contentContainerStyle={styles.form}
    >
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
  line: text.detail,
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  choices: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    minWidth: 0,
  },
  ownRow: { flexBasis: "100%" },
  grow: { flex: 1, minWidth: 120 },
  input: field,
  details: band,
  form: { gap: spacing.small, padding: spacing.medium },
});
