import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLine } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useCovered, useInFront } from "../shell/in-front";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { type HeldLine, type ListWriter, type LiveLine, writerInList } from "../sync/live-lane";
import { useLiveList } from "../sync/use-live-page";
import { lineOf, markdownOf } from "../text/line-blocks";
import type { LineTyping } from "../text/line-typing";
import type { Caret, Line } from "../text/lines";
import { codePointsBefore, indexAfterCodePoints } from "../text/typed-text";
import type { LiveTyping, Writers } from "../text/writer-mark";

/** A space's list, or the document of a task, an event or a budget item in it, on the live lane:
 *  who else writes in which of its lines and what they type there, and what this device's person
 *  types, for them to see as they type. */
export type ListLive = {
  readonly spaceId: string;
  /** Whether typing here is shared as it happens: not while it changes a budget draft, whose
   *  changes others see once they're saved. */
  readonly shared: boolean;
  readonly writers: Writers;
  /** The lines someone else is writing in, which nothing here changes meanwhile. */
  readonly held: ReadonlySet<string>;
  /** What someone else is typing in a line they write in, before it's saved, or null. */
  live(line: Line): LiveTyping | null;
  /** Hears that the device's person typed in a line, which keeps it theirs. */
  typed(line: Line): void;
  /** Hears where their caret is, to show the others with what they typed. */
  selected(caret: Caret): void;
  /** Hears the lines as the device's person has them now, typing included. */
  follow(lines: readonly Line[]): void;
};

const noneHeld: HeldLine[] = [];
const nothingLive: ReadonlyMap<string, LiveLine> = new Map();

/** Follows who else writes where in the list of the space `spaceId` and what they type, once
 *  `ListOnLane` puts the device in it, unless typing there isn't `shared`: then it shows nobody's
 *  and shares none. */
export function useListLive(
  spaceId: string,
  state: SyncState,
  sync: HouseholdSync,
  shared = true,
): ListLive {
  const lane = useSyncExternalStore(sync.live.subscribe, sync.live.getListState);
  const inList = shared && lane.listSpaceId === spaceId;
  const heldLines = inList ? lane.listHeld : noneHeld;
  const liveLines = inList ? lane.liveLines : nothingLive;
  const writers = useMemo<Writers>(
    () => ({
      byLine: new Map(heldLines.map(({ lineId, memberId }) => [lineId, memberId])),
      members: state.members,
    }),
    [heldLines, state.members],
  );
  const held = useMemo(() => new Set(writers.byLine.keys()), [writers]);
  const last = useRef<Line | null>(null);
  const lines = useRef<readonly Line[]>([]);

  return {
    spaceId,
    shared,
    writers,
    held,
    live: (line) => {
      const typed = liveLines.get(line.id);
      if (!typed || typed.memberId !== writers.byLine.get(line.id)) return null;
      const shown = listLineOf(state, line.id)
        ? lineOf({ id: line.id, markdown: typed.text })
        : { ...line, text: typed.text };
      return { line: shown, caret: indexAfterCodePoints(shown.text, typed.caret) };
    },
    typed: (line) => {
      last.current = line;
      if (shared && spaceOfLine(sync.getState(), line.id) === spaceId) {
        sync.live.typed(line.id, "list");
      }
    },
    selected: ({ lineId, selection }) => {
      const line =
        last.current?.id === lineId ? last.current : lines.current.find(({ id }) => id === lineId);
      const now = sync.getState();
      if (!shared || !line || spaceOfLine(now, lineId) !== spaceId) return;
      last.current = line;
      const text = listLineOf(now, lineId) ? markdownOf(line) : line.text;
      sync.live.showTyping(lineId, text, codePointsBefore(line.text, selection.end));
    },
    follow: (typed) => {
      lines.current = typed;
    },
  };
}

/** Who else writes the title of `item` in its space's list, or in a document there, while a view
 *  showing that list or document has put the device in it, and what they've typed of it: or null.
 *  Renders only when either changes. */
export function useTitleWriter(
  sync: HouseholdSync,
  item: { id: string; spaceId: string },
): ListWriter | null {
  const { id, spaceId } = item;
  const writer = () => writerInList(sync.live.getListState(), spaceId, id);
  const memberId = useSyncExternalStore(sync.live.subscribe, () => writer()?.memberId ?? null);
  const typed = useSyncExternalStore(sync.live.subscribe, () => writer()?.typed ?? null);
  return memberId === null ? null : { memberId, typed };
}

/** Puts the device in the list `live` follows while the view showing its lines is in front and
 *  uncovered, and keeps the line the caret is in its person's while `editable` and typing there is
 *  shared. Renders nothing, so layers coming over the view re-render only it. */
export function ListOnLane({
  live,
  typing,
  state,
  sync,
  editable,
}: {
  live: ListLive;
  typing: LineTyping;
  state: SyncState;
  sync: HouseholdSync;
  editable: boolean;
}): null {
  const inFront = useInFront();
  const covered = useCovered();
  const on = inFront && !covered;
  useLiveList(sync.live, live.spaceId, on);
  useListWriting(live, typing, state, sync, editable && on && live.shared);
  return null;
}

function useListWriting(
  live: ListLive,
  typing: LineTyping,
  state: SyncState,
  sync: HouseholdSync,
  editable: boolean,
): void {
  live.follow(typing.lines);
  const caretLineId = typing.caretLineId;
  const writingIn =
    editable &&
    caretLineId !== null &&
    spaceOfLine(state, caretLineId) === live.spaceId &&
    !live.held.has(caretLineId)
      ? caretLineId
      : null;
  const latest = useRef({ live, typing });
  latest.current = { live, typing };
  useEffect(() => {
    if (writingIn === null) return;
    sync.live.write(writingIn, "list");
    const caret = latest.current.typing.caret();
    if (caret?.lineId === writingIn) latest.current.live.selected(caret);
    return () => queueMicrotask(() => sync.live.stopWriting(writingIn));
  }, [sync, writingIn]);
}

function spaceOfLine(state: SyncState, lineId: string): string | null {
  const line = listLineOf(state, lineId);
  if (line) return line.spaceId;
  const item = state.items.get(lineId) ?? state.budget?.items.get(lineId);
  return item?.kind === ItemKind.TASK || item?.kind === ItemKind.BUDGET ? item.spaceId : null;
}

function listLineOf(state: SyncState, lineId: string): ListLine | undefined {
  return state.listLines.get(lineId) ?? state.budget?.listLines.get(lineId);
}
