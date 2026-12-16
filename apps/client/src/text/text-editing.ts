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
import { BlockDrafts } from "./block-drafts";
import { lineOf, markdownOf, pageLineRules } from "./line-blocks";
import { type LinePlace, type LineTyping, useLineTyping } from "./line-typing";
import type { Line } from "./lines";
import {
  blocksIn,
  groupBelow,
  groupsOn,
  groupWidthWithin,
  newTextSpot,
  type ShownPart,
  showsWithin,
} from "./text-groups";

/** New text waiting where the caret is, before anything is typed: its group and first block, as
 *  they'll be made once something is, and the `box` its page shows in, as a shown group's. */
export type WaitingText = { group: TextGroup; block: TextBlock; box: Box };

/** Typed text on a page as someone edits it, and what they can do to it. Text can be changed only
 *  while the device is up to date with the household, and never on a read-only page. */
export type TextEditing = {
  editable: boolean;
  /** Whether the page's text sits on its guides, whose rows and columns placing, moving and
   *  narrowing it keep to. */
  onGuides: boolean;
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
   *  once something is typed, so that leaving it makes nothing. */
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
  finish(): void;
};

/** Edits the text on a page, unless `readOnly`, such as an archived space's, and that of the pages
 *  in `inBoxes`, where text placed within a box goes and stays, keeping it on the page's guides if
 *  it sits `onGuides`. Sends a block's text when typing pauses or the caret leaves it, and ends
 *  editing offline or when the page changes. */
export function useTextEditing(
  pageId: string,
  page: PageSize,
  state: SyncState,
  sync: HouseholdSync,
  readOnly = false,
  inBoxes: readonly PageInBox[] = noBoxes,
  onGuides = false,
): TextEditing {
  const editable = !readOnly && state.status === "up-to-date";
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
  const latest = useRef({ groupId, stop: () => {} });
  const finish = useCallback(() => {
    drafts.flush();
    const now = sync.getState();
    const editing = latest.current.groupId;
    if (editing) {
      const empty = blocksIn(editing, now.textBlocks).every(
        ({ markdown }) => readBlockMarkdown(markdown).runs.length === 0,
      );
      if (now.textGroups.has(editing) && empty) sync.deleteTextGroup(editing);
    }
    latest.current.stop();
    setGroupId(null);
    setPlacing(false);
    setWaiting(null);
  }, [drafts, sync]);

  const place: LinePlace = {
    rules: pageLineRules,
    lines,
    editable,
    write: (written) => {
      drafts.dropAll();
      if (makeWaiting(written)) return;
      if (groupId !== null) sync.writeLines(groupId, written);
    },
    type: (line) => {
      if (waiting?.block.id === line.id) {
        if (line.text !== "") makeWaiting([line]);
        return;
      }
      drafts.type(line.id, markdownOf(line));
    },
    leave: (lineId) => drafts.leave(lineId),
    finish,
  };
  const typing = useLineTyping(place);
  latest.current = { groupId, stop: typing.stop };
  const caretLineId = typing.caretLineId;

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

  const group = groupId === null ? undefined : state.textGroups.get(groupId);
  const caretIndex = blocks.findIndex(({ id }) => id === caretLineId);
  const shown: ShownPart = (group && boxesShownOn(pageId, page, inBoxes).get(group.pageId)) ?? page;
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
      if (waiting) {
        typing.caretAt(waiting.block.id, { start: 0, end: 0 });
        return;
      }
      finish();
      const spot = newTextSpot(pageId, page, inBoxes, tap, onGuides);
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
    finish,
  };
}

const noBoxes: readonly PageInBox[] = [];
