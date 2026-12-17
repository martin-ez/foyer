import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import type { HeldLine, LiveLine } from "../sync/live-lane";
import { useLiveList } from "../sync/use-live-page";
import { lineOf, markdownOf } from "../text/line-blocks";
import type { LineTyping } from "../text/line-typing";
import type { Caret, Line } from "../text/lines";
import { codePointsBefore, indexAfterCodePoints } from "../text/typed-text";
import type { LiveTyping, Writers } from "../text/writer-mark";

/** A space's list, or the document of a task or an event in it, on the live lane: who else writes
 *  in which of its lines and what they type there, and what this device's person types, for them
 *  to see as they type. */
export type ListLive = {
  readonly spaceId: string;
  /** Whether the device shows the lines now, in front. */
  readonly on: boolean;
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

/** Puts the device in the list of the space `spaceId` on the live lane while it's `on` showing its
 *  lines, and follows who else writes where in it and what they type. */
export function useListLive(
  spaceId: string,
  on: boolean,
  state: SyncState,
  sync: HouseholdSync,
): ListLive {
  useLiveList(sync.live, spaceId, on);
  const lane = useSyncExternalStore(sync.live.subscribe, sync.live.getListState);
  const inList = lane.listSpaceId === spaceId;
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
  const { listLines } = state;

  return {
    spaceId,
    on,
    writers,
    held,
    live: (line) => {
      const typed = liveLines.get(line.id);
      if (!typed || typed.memberId !== writers.byLine.get(line.id)) return null;
      const shown = listLines.has(line.id)
        ? lineOf({ id: line.id, markdown: typed.text })
        : { ...line, text: typed.text };
      return { line: shown, caret: indexAfterCodePoints(shown.text, typed.caret) };
    },
    typed: (line) => {
      last.current = line;
      if (spaceOfLine(sync.getState(), line.id) === spaceId) sync.live.typed(line.id, "list");
    },
    selected: ({ lineId, selection }) => {
      const line =
        last.current?.id === lineId ? last.current : lines.current.find(({ id }) => id === lineId);
      const now = sync.getState();
      if (!line || spaceOfLine(now, lineId) !== spaceId) return;
      last.current = line;
      const text = now.listLines.has(lineId) ? markdownOf(line) : line.text;
      sync.live.showTyping(lineId, text, codePointsBefore(line.text, selection.end));
    },
    follow: (typed) => {
      lines.current = typed;
    },
  };
}

/** Keeps the line the caret is in the device's person's while they're in it, as `live` shows
 *  the lines and `editable` lets them change them, and shows the others what's in it and where the
 *  caret is as they come in. */
export function useListWriting(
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
    live.on &&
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

/** The space whose list shows a line or a task, by its id, or null for anything else, such as a
 *  line not saved yet. */
function spaceOfLine(state: SyncState, lineId: string): string | null {
  const line = state.listLines.get(lineId);
  if (line) return line.spaceId;
  const item = state.items.get(lineId);
  return item?.kind === ItemKind.TASK ? item.spaceId : null;
}
