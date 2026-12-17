import { create } from "@bufbuild/protobuf";
import {
  type Box,
  newId,
  type PageSize,
  readBlockMarkdown,
  type TextBlockKind,
} from "@foyer/shared";
import {
  type TextBlock,
  TextBlockSchema,
  type TextGroup,
  TextGroupSchema,
} from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { boxesShownOn, type PageInBox } from "../page/page-in-box";
import type { Point } from "../page/sheet-camera";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import type { LiveState } from "../sync/live-lane";
import { BlockDrafts } from "./block-drafts";
import { lineOf, markdownOf, notebookLineRules, pageLineRules } from "./line-blocks";
import type { LineExtra } from "./line-choices";
import { type LinePlace, type LineTyping, useLineTyping } from "./line-typing";
import { type Line, liftOut } from "./lines";
import {
  blocksIn,
  groupBelow,
  groupMovedTo,
  groupsOn,
  groupWidthWithin,
  newTextSpot,
  type ShownPart,
  showsWithin,
} from "./text-groups";
import type { Writers } from "./writer-mark";

/** New text waiting where the caret is, before anything is typed: its group and first block, as
 *  they'll be made once something is, and the `box` its page shows in, as a shown group's. */
export type WaitingText = { group: TextGroup; block: TextBlock; box: Box };

/** A line taken out of a page's text as it turns into something else, such as a sticker: its
 *  words, the corner it lay at, in the page's points, and a way to put it back as text, or null
 *  when it held no words. */
export type TakenLine = { words: string; corner: Point; putBack: (() => void) | null };

/** How a page whose text can't hold tasks takes a line turned into one out of its text: `topOf`
 *  says how far down its group a line lies, and `take` hears the line taken. */
export type TaskLines = {
  topOf(groupId: string, lineId: string): number;
  take(taken: TakenLine): void;
};

/** Typed text on a page as someone edits it, and what they can do to it. Text can be changed only
 *  while the device is up to date with the household, and never on a read-only page, nor a line
 *  someone else is writing in. */
export type TextEditing = {
  editable: boolean;
  /** Whether the page's text sits on its guides, whose rows and columns placing, moving and
   *  narrowing it keep to. */
  onGuides: boolean;
  /** Who else is writing in which of the page's lines. */
  writers: Writers;
  /** Whether the next tap on the page puts new text there. */
  placing: boolean;
  /** The group being edited, or null: the waiting text's while it waits. */
  groupId: string | null;
  /** New text waiting for something to be typed, which makes it, or null. */
  waiting: WaitingText | null;
  /** Typing in the lines of the group edited. */
  typing: LineTyping;
  /** The block the caret is in, while a group is edited. */
  focusedBlockId: string | null;
  /** The kind of the block the caret is in, if any. */
  focusedKind: TextBlockKind | null;
  startPlacing(): void;
  cancelPlacing(): void;
  place(tap: Point): void;
  /** Puts the caret where new text would go at `tap`, as `place` does, but makes the text only
   *  once something is typed, so that leaving it makes nothing. Text edited or waiting elsewhere
   *  is finished first. */
  waitAt(tap: Point): void;
  edit(groupId: string): void;
  setKind(kind: TextBlockKind): void;
  indent(by: 1 | -1): void;
  toggleStyle(style: "bold" | "italic"): void;
  canSplit: boolean;
  split(at: Point): void;
  canJoin: boolean;
  joinBelow(): void;
  resize(width: number): void;
  move(groupId: string, to: Point): void;
  remove(): void;
  /** Takes the line `lineId` out of the text edited, and stops editing, as the line turns into
   *  something else. Returns null when it isn't there. */
  takeLine(lineId: string): TakenLine | null;
  finish(): void;
};

/** Edits a page's text, unless `readOnly`, on its guides if `onGuides`, and in `inBoxes`' boxes,
 *  with `extras` in its menu of kinds. Sends a block when typing pauses or the caret leaves it,
 *  ends offline or on another page, and while `live` has it there, keeps others off its line. */
export function useTextEditing(
  pageId: string,
  page: PageSize,
  state: SyncState,
  sync: HouseholdSync,
  live: LiveState,
  readOnly = false,
  inBoxes: readonly PageInBox[] = noBoxes,
  extras: readonly LineExtra[] = noExtras,
  onGuides = false,
  /** Where lines turned into tasks go, taken out of the text. */
  tasks?: TaskLines,
): TextEditing {
  const editable = !readOnly && state.status === "up-to-date";
  const onPage = live.pageId === pageId;
  const heldLines = onPage ? live.held : noneHeld;
  const writers = useMemo<Writers>(
    () => ({
      byLine: new Map(heldLines.map(({ lineId, memberId }) => [lineId, memberId])),
      members: state.members,
    }),
    [heldLines, state.members],
  );
  const [placing, setPlacing] = useState(false);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<WaitingText | null>(null);
  const drafts = useMemo(
    () =>
      new BlockDrafts((blockId, markdown) => {
        const block = sync.getState().textBlocks.get(blockId);
        if (block && block.markdown !== markdown) sync.editBlock(blockId, markdown);
      }),
    [sync],
  );
  const held = useMemo(() => new Set(writers.byLine.keys()), [writers]);

  const blocks = useMemo(
    () => (groupId === null ? [] : blocksIn(groupId, state.textBlocks)),
    [groupId, state.textBlocks],
  );
  const lines = useMemo(
    () => (waiting && waiting.group.id === groupId ? [lineOf(waiting.block)] : blocks.map(lineOf)),
    [waiting, groupId, blocks],
  );
  const makeWaiting = (made: readonly Line[]): boolean => {
    if (!waiting || waiting.group.id !== groupId) return false;
    const { group } = waiting;
    sync.addLines(group.pageId, { x: group.x, y: group.y }, group.width, group.id, made);
    setWaiting(null);
    return true;
  };
  const latest = useRef({ groupId, held, stop: () => {} });
  const finish = useCallback(() => {
    drafts.flush();
    const now = sync.getState();
    const editing = latest.current.groupId;
    if (editing) {
      const blocks = blocksIn(editing, now.textBlocks);
      const empty = blocks.every(({ markdown }) => readBlockMarkdown(markdown).runs.length === 0);
      const othersIn = blocks.some(({ id }) => latest.current.held.has(id));
      if (now.textGroups.has(editing) && empty && !othersIn) sync.deleteTextGroup(editing);
    }
    latest.current.stop();
    setGroupId(null);
    setPlacing(false);
    setWaiting(null);
  }, [drafts, sync]);

  const group = groupId === null ? undefined : state.textGroups.get(groupId);
  const shown: ShownPart = (group && boxesShownOn(pageId, page, inBoxes).get(group.pageId)) ?? page;
  const landsAway = (lineId: string, corner: Point): Point | null => {
    const out = liftOut(lines, lineId);
    const made = !waiting || waiting.group.id !== groupId;
    if (!group || !out || !editable || !made || out.lifted.some(({ id }) => held.has(id))) {
      return null;
    }
    return groupMovedTo(group, corner, shown, onGuides);
  };

  const take = (lineId: string, written: readonly Line[]): TakenLine | null => {
    const line = written.find(({ id }) => id === lineId);
    if (!line || groupId === null) return null;
    drafts.flush();
    const waits = waiting !== null && waiting.group.id === groupId;
    const made = waits ? undefined : state.textGroups.get(groupId);
    const from = waits ? waiting.group : made;
    if (!from) return null;
    const corner = { x: from.x, y: from.y + (tasks?.topOf(groupId, lineId) ?? 0) };
    const rest = written.filter(({ id }) => id !== lineId);
    if (made) sync.writeLines(made.id, rest);
    finish();
    const words = line.text;
    if (!made || words.trim() === "") return { words, corner, putBack: null };
    const asText = written.map((each): Line => (each.id === lineId ? asParagraph(each) : each));
    const putBack = () => {
      if (sync.getState().textGroups.has(made.id)) {
        sync.writeLines(made.id, asText);
        return;
      }
      const again = asText.map((each) => ({ ...each, id: newId() }));
      sync.addLines(made.pageId, { x: made.x, y: made.y }, made.width, newId(), again);
    };
    return { words, corner, putBack };
  };

  const place: LinePlace = {
    rules: tasks ? notebookLineRules : pageLineRules,
    lines,
    editable,
    held,
    write: (written) => {
      drafts.dropAll();
      const task = tasks && written.find(({ kind }) => kind === "task");
      if (tasks && task) {
        const taken = take(task.id, written);
        if (taken) tasks.take(taken);
        return;
      }
      if (makeWaiting(written)) return;
      if (groupId !== null) sync.writeLines(groupId, written);
    },
    type: (line) => {
      if (waiting?.block.id === line.id) {
        if (line.text !== "") makeWaiting([line]);
        return;
      }
      drafts.type(line.id, markdownOf(line));
      if (onPage) sync.live.typed(line.id);
    },
    leave: (lineId) => drafts.leave(lineId),
    extras,
    away: {
      at: (lineId, corner) => {
        const at = landsAway(lineId, corner);
        return at && group ? { x: at.x - group.x, y: at.y - group.y } : null;
      },
      land: (lineId, corner) => {
        const at = landsAway(lineId, corner);
        const out = liftOut(typing.lines, lineId);
        if (!at || !out || groupId === null) return;
        drafts.flush();
        const caret = typing.caret();
        const into = sync.liftOutLines(groupId, out.lifted, at);
        if (into === null) return;
        typing.forget();
        if (caret && into !== groupId && out.lifted.some(({ id }) => id === caret.lineId)) {
          setGroupId(into);
          typing.caretAt(caret.lineId, caret.selection);
        }
      },
    },
    finish,
  };
  const typing = useLineTyping(place);
  latest.current = { groupId, held, stop: typing.stop };
  const caretLineId = typing.caretLineId;

  const writingIn =
    editable &&
    onPage &&
    caretLineId !== null &&
    state.textBlocks.has(caretLineId) &&
    !held.has(caretLineId)
      ? caretLineId
      : null;
  useEffect(() => {
    if (writingIn === null) return;
    sync.live.write(writingIn);
    return () => queueMicrotask(() => sync.live.stopWriting(writingIn));
  }, [sync, writingIn]);

  const groupGone =
    groupId !== null && !state.textGroups.has(groupId) && waiting?.group.id !== groupId;
  useEffect(() => {
    if (groupGone) {
      drafts.flush();
      latest.current.stop();
      setGroupId(null);
    }
  }, [groupGone, drafts]);
  useEffect(() => {
    if (!editable) finish();
  }, [editable, finish]);
  useEffect(() => {
    void pageId;
    return () => finish();
  }, [pageId, finish]);

  const startEditing = (next: string) => {
    if (groupId !== null && groupId !== next) finish();
    setPlacing(false);
    setGroupId(next);
  };

  const caretIndex = blocks.findIndex(({ id }) => id === caretLineId);
  const below = group
    ? groupBelow(
        group,
        groupsOn(group.pageId, state.textGroups).filter((each) => showsWithin(each, shown)),
      )
    : null;
  const focusedLine = typing.lines.find(({ id }) => id === caretLineId);

  return {
    editable,
    onGuides,
    writers,
    placing,
    groupId,
    waiting,
    typing,
    focusedBlockId: caretLineId,
    focusedKind: focusedLine && focusedLine.kind !== "task" ? focusedLine.kind : null,
    startPlacing: () => {
      if (!editable) return;
      finish();
      setPlacing(true);
    },
    cancelPlacing: () => setPlacing(false),
    place: (tap) => {
      if (!editable) return;
      const spot = newTextSpot(pageId, page, inBoxes, tap, onGuides);
      const made = sync.addText(spot.pageId, spot.at, spot.width, "");
      startEditing(made.groupId);
      typing.caretAt(made.blockId, { start: 0, end: 0 });
    },
    waitAt: (tap) => {
      if (!editable) return;
      const spot = newTextSpot(pageId, page, inBoxes, tap, onGuides);
      if (waiting && waitsAt(waiting, spot)) {
        typing.caretAt(waiting.block.id, { start: 0, end: 0 });
        return;
      }
      finish();
      const box = boxesShownOn(pageId, page, inBoxes).get(spot.pageId) ?? { x: 0, y: 0, ...page };
      const made = create(TextGroupSchema, {
        id: newId(),
        pageId: spot.pageId,
        ...spot.at,
        width: spot.width,
      });
      const block = create(TextBlockSchema, { id: newId(), groupId: made.id, markdown: "" });
      setWaiting({ group: made, block, box });
      setGroupId(made.id);
      typing.caretAt(block.id, { start: 0, end: 0 });
    },
    edit: (next) => {
      if (!editable) return;
      startEditing(next);
      const last = blocksIn(next, state.textBlocks).at(-1);
      if (!last) return;
      const end = lineOf(last).text.length;
      typing.caretAt(last.id, { start: end, end });
    },
    setKind: (kind) => typing.turnInto(kind),
    indent: (by) => {
      if (caretLineId !== null) typing.step(caretLineId, by);
    },
    toggleStyle: (style) => typing.toggleStyle(style),
    canSplit: editable && caretIndex > 0,
    split: (at) => {
      const caret = typing.caret();
      if (!caret || caretIndex <= 0 || !editable) return;
      drafts.flush();
      const made = sync.splitTextGroup(caret.lineId, at);
      if (!made) return;
      typing.forget();
      setGroupId(made);
      typing.caretAt(caret.lineId, caret.selection);
    },
    canJoin: editable && below !== null,
    joinBelow: () => {
      if (!group || !below || !editable) return;
      drafts.flush();
      sync.joinTextGroups(group.id, below.id);
      typing.forget();
    },
    resize: (width) => {
      if (!group || !editable) return;
      const fits = groupWidthWithin(group, width, shown, onGuides);
      if (fits !== group.width) sync.resizeTextGroup(group.id, fits);
    },
    move: (moved, to) => {
      if (!editable) return;
      sync.moveTextGroup(moved, to.x, to.y);
    },
    remove: () => {
      if (!group) return;
      drafts.dropAll();
      sync.deleteTextGroup(group.id);
      typing.stop();
      setGroupId(null);
    },
    takeLine: (lineId) => take(lineId, typing.lines),
    finish,
  };
}

function asParagraph(line: Line): Line {
  return { ...line, kind: "paragraph", depth: 0 };
}

function waitsAt(waiting: WaitingText, spot: ReturnType<typeof newTextSpot>): boolean {
  const { group } = waiting;
  return group.pageId === spot.pageId && group.x === spot.at.x && group.y === spot.at.y;
}

const noBoxes: readonly PageInBox[] = [];

const noneHeld: LiveState["held"] = [];

const noExtras: readonly LineExtra[] = [];
