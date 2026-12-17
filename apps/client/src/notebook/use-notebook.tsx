import { itemPageId, newId, type PageGuides, type PageSize } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ReactNode, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { text, useLayout } from "../design/styles";
import { NotebookHead } from "../page/notebook-head";
import { notebookRuling } from "../page/notebook-ruling";
import { type OpenPage, sizeOf } from "../page/open-page";
import type { NextPage, Turning } from "../page/page-bar";
import type { Ruling } from "../page/page-drawing";
import { PageTurningContext } from "../page/page-turning";
import { PageView } from "../page/page-view";
import { useHousehold } from "../shell/household";
import { useToday } from "../shell/today";
import { spaceCoverColour } from "../spaces/space-colours";
import { archivedSpaceOf } from "../sync/household-sync";
import {
  headOf,
  type NotePage,
  notebookPages,
  notesInOrder,
  pageChangedToday,
  titleOf,
  untitledNoteTitle,
} from "./notes";
import { usePageTurn } from "./use-page-turn";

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
  /** Whether notes can be added to the notebook and changed, as they can't in an archived space. */
  writable: boolean;
  /** The note whose page is shown, with that page, unless it's the fresh page or there's none. */
  shown: { note: Item; page: NotePage } | undefined;
  /** Turns to the fresh page at the notebook's end, which becomes a note once something is put on
   *  it. */
  newNote: () => void;
  /** Adds a page to the shown note and turns to it. */
  addPage: () => void;
  /** Deletes the shown page, one added to its note, and turns back a page. */
  deletePage: () => void;
  /** Turns to the page before the shown note, as it's deleted or moved out of the notebook. */
  leaveNote: () => void;
  /** Opens an item from the notebook: a note of its space on its first page, and anything else
   *  as the notebook was told to. */
  openItem: (itemId: string) => void;
  /** How many notes the notebook holds, and the title of the one whose page anyone changed last
   *  today, if any. */
  summary: { notes: number; changedToday: string | null };
  /** Works out again which page the notebook opens on, as when it's opened. */
  reopen: () => void;
};

/** The notebook of the space `spaceId`, open on the note `openNoteId`'s first page, else the page
 *  changed last today, else a fresh page at its end. Items opened from it that aren't its notes
 *  open with `onOpenItem`. A swipe turns its pages while `swipes`, by default on a phone. */
export function useNotebook(
  spaceId: string,
  {
    openNoteId,
    swipes,
    onOpenItem,
  }: {
    openNoteId?: string;
    swipes?: boolean;
    onOpenItem: (itemId: string) => void;
  },
): Notebook {
  const { state, sync } = useHousehold();
  const layout = useLayout();
  const [shownPageId, setShownPageId] = useState<string | null>(
    openNoteId === undefined ? null : itemPageId(openNoteId),
  );
  const [fresh, setFresh] = useState<FreshNote | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);
  const space = [...state.spaces, ...state.archivedSpaces].find(({ id }) => id === spaceId);
  const writable = space !== undefined && archivedSpaceOf(state, { spaceId }) === undefined;
  const notePages = notebookPages(state, spaceId);
  const today = useToday();
  const settled = state.status !== "connecting" && state.status !== "catching-up";

  const startFresh = (noteId = newId()): FreshNote => {
    const started = { noteId };
    sync.startFreshNote({ noteId, spaceId });
    setFresh(started);
    return started;
  };
  let freshNote = fresh !== null && !state.items.has(fresh.noteId) ? fresh : null;
  if (freshNote === null && writable && settled) freshNote = startFresh();
  else if (freshNote === null && fresh !== null) setFresh(null);
  const freshAtEnd = writable ? freshNote : null;
  const pages = freshAtEnd ? [...notePages, freshPageOf(freshAtEnd)] : notePages;
  const isFresh = (page: NotePage) => page.noteId === freshAtEnd?.noteId;

  if (shownPageId === null && settled) {
    const changed = pageChangedToday(notePages, state.pages, today);
    if (changed) setShownPageId(changed.pageId);
    else if (freshAtEnd) setShownPageId(itemPageId(freshAtEnd.noteId));
  }

  const changedToday = pageChangedToday(notePages, state.pages, today);
  const changedNote = changedToday && state.items.get(changedToday.noteId);
  const shown =
    pages.find(({ pageId }) => pageId === shownPageId) ??
    (shownPageId === null ? changedToday : null) ??
    pages.at(-1);
  const note = shown && state.items.get(shown.noteId);
  const shownFresh = shown !== undefined && isFresh(shown);
  const at = shown ? pages.indexOf(shown) : -1;

  const showNote = (noteId: string) => setShownPageId(itemPageId(noteId));
  const open = (itemId: string) => {
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE && item.spaceId === spaceId) showNote(itemId);
    else onOpenItem(itemId);
  };

  const step = (steps: -1 | 1) => {
    const to = pages[at + steps];
    if (!to) return;
    setShownPageId(to.pageId);
    if (isFresh(to)) setPrinting(to.pageId);
  };
  const canGoBack = at > 0;
  const canGoOn = at >= 0 && at < pages.length - 1;
  const turn = usePageTurn({ canGoBack, canGoOn, shown: shown?.pageId, onTurned: step });
  const turning = { canGoBack, canGoOn, onStep: turn.step };
  const name = space ? nameOf(space) : "This space";
  const headOn = (page: NotePage): ReactNode => {
    const head = space && headOf(page, state.items.get(page.noteId), isFresh(page), today);
    if (!head) return null;
    const size = sizeOf(openPageOf(page, freshAtEnd, today), state.pages);
    return (
      <NotebookHead
        key={page.pageId}
        page={size}
        space={space}
        printIn={isFresh(page) && printing === page.pageId}
        {...head}
      />
    );
  };
  const before = at > 0 ? pages[at - 1] : undefined;
  const after = at >= 0 ? pages[at + 1] : undefined;
  const sizeOn = (page: NotePage | undefined) =>
    page ? sizeOf(openPageOf(page, freshAtEnd, today), state.pages) : null;
  const guidesOn = (page: NotePage | undefined) => (page ? sync.guidesOf(page.pageId) : null);
  const previousSize = sizeOn(before);
  const nextSize = sizeOn(after);
  const previousRuling = useRulingOf(guidesOn(before), previousSize);
  const nextRuling = useRulingOf(guidesOn(after), nextSize);
  const printOf = (page: NotePage | undefined, size: PageSize | null, ruling?: Ruling) =>
    page && size ? { size, ruling, printed: isFresh(page) ? undefined : headOn(page) } : undefined;
  const previous = printOf(before, previousSize, previousRuling);
  const next = printOf(after, nextSize, nextRuling);
  const onPage = shown !== undefined && (note !== undefined || shownFresh);
  const cover = space && shown && !after ? spaceCoverColour(space.colour) : undefined;
  const leaveNote = () => {
    if (!shown) return;
    const first = pages.findIndex(({ noteId }) => noteId === shown.noteId);
    const after = pages.find((page, index) => index > first && page.noteId !== shown.noteId);
    setShownPageId(pages[first - 1]?.pageId ?? after?.pageId ?? null);
  };

  return {
    name,
    size: shown ? sizeOf(openPageOf(shown, freshAtEnd, today), state.pages) : undefined,
    where: shown ? `Page ${at + 1} of ${pages.length}` : undefined,
    turning,
    onTurn: canGoOn ? () => turn.step(1) : undefined,
    next,
    cover,
    onPage,
    page:
      shown && onPage ? (
        <PageTurningContext
          value={{
            turn: turn.turn,
            moving: turn.moving,
            byFinger: turn.byFinger,
            previous,
            next,
            cover,
            canGoBack,
            canGoOn,
            swipes: swipes ?? !layout.wide,
            catches: turn.catches,
            hold: turn.hold,
            follow: turn.follow,
            letGo: turn.letGo,
          }}
        >
          <PageView
            page={openPageOf(shown, freshAtEnd, today)}
            bound={{ turned: at }}
            onOpenItem={open}
            typedByTap
          >
            {headOn(shown)}
          </PageView>
        </PageTurningContext>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.line}>No notes in {name} yet.</Text>
        </View>
      ),
    writable,
    shown: shown && note && !shownFresh ? { note, page: shown } : undefined,
    newNote: () => {
      const started = freshAtEnd ?? (writable ? startFresh() : null);
      if (!started) return;
      const { pageId } = freshPageOf(started);
      setShownPageId(pageId);
      setPrinting(pageId);
    },
    addPage: () => {
      if (note && !shownFresh) setShownPageId(sync.addNotePage(note.id));
    },
    deletePage: () => {
      if (!shown || shown.number === 1) return;
      sync.deleteNotePage(shown.pageId);
      setShownPageId(pages[at - 1]?.pageId ?? null);
    },
    leaveNote,
    openItem: open,
    summary: {
      notes: notesInOrder(state.items.values()).filter((item) => item.spaceId === spaceId).length,
      changedToday: changedNote ? titleOf(changedNote) : null,
    },
    reopen: () => {
      setShownPageId(null);
      setPrinting(null);
    },
  };
}

function useRulingOf(guides: PageGuides | null, size: PageSize | null): Ruling | undefined {
  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  return useMemo(
    () => (guides ? notebookRuling(guides, { width, height }) : undefined),
    [guides, width, height],
  );
}

type FreshNote = { noteId: string };

function freshPageOf(fresh: FreshNote): NotePage {
  return { noteId: fresh.noteId, pageId: itemPageId(fresh.noteId), number: 1 };
}

function openPageOf(
  { noteId, pageId, number }: NotePage,
  fresh: FreshNote | null,
  today: string,
): OpenPage {
  const title = fresh?.noteId === noteId ? { title: untitledNoteTitle(today) } : {};
  return pageId === itemPageId(noteId)
    ? { kind: "item", itemId: noteId, number, ...title }
    : { kind: "item", itemId: noteId, pageId, number };
}

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.detail,
});
