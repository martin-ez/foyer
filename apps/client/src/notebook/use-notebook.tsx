import { itemPageId, limitItemTitle, newId, type PageSize } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { Button, RoundButton } from "../design/buttons";
import { band, field, text, useLayout } from "../design/styles";
import { spacing } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import { NotebookHead } from "../page/notebook-head";
import { notebookRuling } from "../page/notebook-ruling";
import { describePage, type OpenPage, sizeOf } from "../page/open-page";
import type { NextPage, Turning } from "../page/page-bar";
import { PageView } from "../page/page-view";
import { Bar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import { spaceCoverColour } from "../spaces/space-colours";
import { archivedSpaceOf, type HouseholdSync, type SyncState } from "../sync/household-sync";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { DeleteTask, NoteNesting } from "../tasks/task-nesting";
import {
  headOf,
  type NotePage,
  newNoteTitle,
  notebookPages,
  notesInOrder,
  pageChangedToday,
} from "./notes";
import { openNote } from "./open-note";

/** A space's notebook, open on one of its pages, as a view shows it. */
export type Notebook = {
  /** The space's name, or Inbox. */
  name: string;
  /** The shown page's size, or none while the notebook has no page to show. */
  size: PageSize | undefined;
  /** Where the shown page is, such as Page 11 of 12. */
  where: string | undefined;
  turning: Turning;
  /** Turns to the next page, when there is one. */
  onTurn: (() => void) | undefined;
  /** What's printed on the next page, for its edge to show. */
  next: NextPage | undefined;
  /** The colour of the notebook's back cover, which comes after its last page. */
  cover: string | undefined;
  /** Whether a page is shown, a note's or the fresh one, rather than a word that there's none. */
  onPage: boolean;
  /** The shown page, or what's said in its place. */
  page: ReactNode;
  /** What's done to the notebook and the note shown: New note, the note's title and pages, what
   *  it's under and where it is, and an item opened from the page. */
  tools: ReactNode;
  /** How many notes the notebook holds, and the title of the one whose page anyone changed last
   *  today, if any. */
  summary: { notes: number; changedToday: string | null };
  /** Works out again which page the notebook opens on, as when it's opened. */
  reopen: () => void;
};

/** The notebook of the space `spaceId`, which opens on the page anyone changed last today, else on
 *  a fresh page at its end that becomes a note once something is put on it, or on `openNoteId`,
 *  reported with `onOpened`, and then stays there until it's reopened. A task or an event opened
 *  from the page opens with `onOpenItem`, when given, or among the notebook's tools. */
export function useNotebook(
  spaceId: string,
  {
    openNoteId,
    onOpened,
    onOpenItem,
  }: {
    openNoteId?: string;
    onOpened?: () => void;
    onOpenItem?: (itemId: string) => void;
  } = {},
): Notebook {
  const { state, sync } = useHousehold();
  const [shownPageId, setShownPageId] = useState<string | null>(null);
  const [fresh, setFresh] = useState<FreshNote | null>(null);
  const [detailsShown, setDetailsShown] = useState(false);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === spaceId);
  const writable = space !== undefined && archivedSpaceOf(state, { spaceId }) === undefined;
  const notePages = notebookPages(state, spaceId);
  if (fresh !== null && state.items.has(fresh.noteId)) setFresh(null);
  const freshShown = fresh !== null && !state.items.has(fresh.noteId);
  const pages = freshShown ? [...notePages, freshPageOf(fresh)] : notePages;
  const today = localToday();

  const startFresh = () => {
    const started = fresh ?? { noteId: newId(), title: newNoteTitle(today) };
    setFresh(started);
    setShownPageId(itemPageId(started.noteId));
  };
  const settled = state.status !== "connecting" && state.status !== "catching-up";
  if (shownPageId === null && settled && openNoteId === undefined) {
    const changed = pageChangedToday(notePages, state.pages, today);
    if (changed) setShownPageId(changed.pageId);
    else if (writable) startFresh();
  }
  useEffect(() => {
    if (fresh) sync.startFreshNote({ noteId: fresh.noteId, spaceId, title: fresh.title });
  }, [fresh, spaceId, sync]);

  const changedToday = pageChangedToday(notePages, state.pages, today);
  const shown =
    pages.find(({ pageId }) => pageId === shownPageId) ??
    (shownPageId === null ? changedToday : null) ??
    pages.at(-1);
  const note = shown && state.items.get(shown.noteId);
  const isFresh = shown !== undefined && freshShown && shown.noteId === fresh.noteId;
  const at = shown ? pages.indexOf(shown) : -1;
  const openItem = openItemId === null ? undefined : state.items.get(openItemId);

  const showNote = (noteId: string) => {
    setShownPageId(itemPageId(noteId));
    setOpenItemId(null);
  };
  const open = (itemId: string) => {
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE && item.spaceId === spaceId) showNote(itemId);
    else if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else if (onOpenItem) onOpenItem(itemId);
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

  const step = (steps: -1 | 1) => {
    const to = pages[at + steps];
    if (to) setShownPageId(to.pageId);
  };
  const turning = { canGoBack: at > 0, canGoOn: at >= 0 && at < pages.length - 1, onStep: step };
  const name = space ? nameOf(space) : "This space";
  const headOn = (page: NotePage): ReactNode => {
    const head =
      space &&
      headOf(page, state.items.get(page.noteId), freshShown && page.noteId === fresh.noteId);
    if (!head) return null;
    const size = sizeOf(openPageOf(page, fresh), state.pages);
    return <NotebookHead page={size} space={space} {...head} />;
  };
  const after = at >= 0 ? pages[at + 1] : undefined;
  const nextGuides = after ? sync.guidesOf(after.pageId) : null;
  const nextSize = after ? sizeOf(openPageOf(after, fresh), state.pages) : null;
  const nextWidth = nextSize?.width ?? 0;
  const nextHeight = nextSize?.height ?? 0;
  const nextRuling = useMemo(
    () =>
      nextGuides ? notebookRuling(nextGuides, { width: nextWidth, height: nextHeight }) : undefined,
    [nextGuides, nextWidth, nextHeight],
  );
  const onPage = shown !== undefined && (note !== undefined || isFresh);
  const deleted = () => setShownPageId(pages[at - 1]?.pageId ?? pages[at + 1]?.pageId ?? null);

  return {
    name,
    size: shown ? sizeOf(openPageOf(shown, fresh), state.pages) : undefined,
    where: shown ? `Page ${at + 1} of ${pages.length}` : undefined,
    turning,
    onTurn: turning.canGoOn ? () => step(1) : undefined,
    next:
      after && nextSize
        ? { size: nextSize, ruling: nextRuling, printed: headOn(after) }
        : undefined,
    cover: space && shown && !after ? spaceCoverColour(space.colour) : undefined,
    onPage,
    page:
      shown && onPage ? (
        <PageView page={openPageOf(shown, fresh)} bound={{ turned: at }} onOpenItem={open}>
          {headOn(shown)}
        </PageView>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.line}>No notes in {name} yet.</Text>
        </View>
      ),
    tools: (
      <>
        {writable ? (
          <Bar oneLine>
            <Button title="New note" disabled={isFresh} onPress={startFresh} />
          </Bar>
        ) : null}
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
        {isFresh ? (
          <Bar oneLine>
            <Text style={styles.line}>
              A new page in {name}. It's kept once something is put on it.
            </Text>
          </Bar>
        ) : shown && note ? (
          <>
            <NoteBar
              key={note.id}
              note={note}
              page={shown}
              state={state}
              sync={sync}
              detailsShown={detailsShown}
              onToggleDetails={() => setDetailsShown(!detailsShown)}
              onShowPage={setShownPageId}
              onPageDeleted={() => setShownPageId(pages[at - 1]?.pageId ?? null)}
            />
            {detailsShown ? (
              <NoteDetails
                note={note}
                state={state}
                sync={sync}
                onOpenItem={open}
                onDeleted={() => {
                  deleted();
                  setDetailsShown(false);
                }}
              />
            ) : null}
          </>
        ) : null}
      </>
    ),
    summary: {
      notes: notesInOrder(state.items.values()).filter((item) => item.spaceId === spaceId).length,
      changedToday: changedToday ? (state.items.get(changedToday.noteId)?.title ?? null) : null,
    },
    reopen: () => {
      setShownPageId(null);
      setOpenItemId(null);
      setDetailsShown(false);
    },
  };
}

type FreshNote = { noteId: string; title: string };

function freshPageOf(fresh: FreshNote): NotePage {
  return { noteId: fresh.noteId, pageId: itemPageId(fresh.noteId), number: 1 };
}

function openPageOf({ noteId, pageId, number }: NotePage, fresh?: FreshNote | null): OpenPage {
  const title = fresh?.noteId === noteId ? { title: fresh.title } : {};
  return pageId === itemPageId(noteId)
    ? { kind: "item", itemId: noteId, number, ...title }
    : { kind: "item", itemId: noteId, pageId, number };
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
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.detail,
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  grow: { flex: 1, minWidth: 120 },
  input: field,
  details: band,
  form: { gap: spacing.small, padding: spacing.medium },
});
