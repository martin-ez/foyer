import { newId } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useEffect, useMemo, useRef, useState } from "react";
import { titleOf } from "../notebook/notes";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { BlockDrafts } from "../text/block-drafts";
import { markdownOf } from "../text/line-blocks";
import { type LinePlace, type LineTyping, useLineTyping } from "../text/line-typing";
import type { Line } from "../text/lines";
import {
  type DocumentEntry,
  descriptionLineId,
  documentEntries,
  documentLines,
  documentRules,
  type WaitingTask,
} from "./document";
import { type ListLive, useListWriting } from "./list-live";

/** Typing in the document of a task or an event: its lines, and what the keyboard and the tools
 *  around them do to them, saved as typing pauses or the caret leaves a line. */
export type DocumentEditing = {
  typing: LineTyping;
  /** Whether the document can be changed: not in an archived space. */
  editable: boolean;
};

/** Types in the document of `item` unless `readOnly`, an empty task's starting with a task line,
 *  but in the lines others write in, as `live` says. `onOpen`, `onTick` and `onDate` open, tick and
 *  date the items under it. With `startsTyping`, the caret waits at its end, in a new task line
 *  after a task's lines. */
export function useDocumentEditing({
  item,
  state,
  sync,
  live,
  readOnly,
  startsTyping = false,
  onOpen,
  onTick,
  onDate,
}: {
  item: Item;
  state: SyncState;
  sync: HouseholdSync;
  live: ListLive;
  readOnly: boolean;
  startsTyping?: boolean;
  onOpen: (itemId: string) => void;
  onTick: (itemId: string) => void;
  onDate: (itemId: string) => void;
}): DocumentEditing {
  const { listLines, items } = state;
  const entries = useMemo(
    () => documentEntries(item.id, listLines.values(), items.values()),
    [item.id, listLines, items],
  );
  const task = item.kind === ItemKind.TASK;
  const [waiting, setWaiting] = useState<readonly WaitingTask[]>(() =>
    startsTyping && task && entries.length > 0 ? [waitingAfter(entries)] : [],
  );
  const [blank] = useState<Line>(() => ({ id: newId(), kind: "task", depth: 0, text: "" }));
  const stored = useMemo(() => documentLines(item, entries, waiting), [item, entries, waiting]);
  const lines = useMemo(() => (stored.length > 0 ? stored : [blank]), [stored, blank]);
  const titles = useMemo(
    () =>
      new Map(
        entries.flatMap((entry) =>
          entry.kind === "item" && entry.item.kind !== ItemKind.TASK
            ? [[entry.item.id, titleOf(entry.item)] as const]
            : [],
        ),
      ),
    [entries],
  );
  const rules = useMemo(() => documentRules(item, titles), [item, titles]);
  const latest = useRef({ item, lines, waiting });
  latest.current = { item, lines, waiting };

  const write = (written: readonly Line[]) => {
    setWaiting(sync.writeDocument(latest.current.item.id, written));
  };
  const drafts = useMemo(
    () =>
      new BlockDrafts((lineId, typed) => {
        const now = sync.getState();
        const parent = latest.current.item;
        if (lineId === descriptionLineId(parent.id)) {
          if (now.items.get(parent.id)?.description !== typed)
            sync.setDescription(parent.id, typed);
          return;
        }
        if (now.listLines.has(lineId)) {
          sync.editLine(lineId, typed);
          return;
        }
        const task = now.items.get(lineId);
        if (task) {
          const title = typed.trim();
          if (
            task.kind === ItemKind.TASK &&
            title !== task.title &&
            sync.titleProblem(title) === null
          ) {
            sync.setTitle(lineId, title);
          }
          return;
        }
        const lines = latest.current.lines.map((line) =>
          line.id === lineId ? { ...line, text: typed } : line,
        );
        setWaiting(sync.writeDocument(parent.id, lines));
      }),
    [sync],
  );
  useEffect(() => () => drafts.flush(), [drafts]);

  const place: LinePlace = {
    rules,
    lines,
    editable: !readOnly,
    held: live.held,
    write: (written) => {
      drafts.dropAll();
      write(written);
    },
    type: (line) => {
      const asMarkdown = state.listLines.has(line.id);
      drafts.type(line.id, asMarkdown ? markdownOf(line) : line.text);
      live.typed(line);
    },
    selected: live.selected,
    leave: (lineId) => drafts.leave(lineId),
    tick: (lineId) => {
      if (items.get(lineId)?.kind === ItemKind.TASK) onTick(lineId);
    },
    opens: (lineId) => items.get(lineId)?.parentId === item.id,
    date: (lineId) => {
      const task = items.get(lineId);
      if (task?.kind !== ItemKind.TASK || task.parentId !== item.id) return;
      drafts.flush();
      onDate(lineId);
    },
    open: (lineId) => {
      drafts.flush();
      onOpen(lineId);
    },
    finish: () => {
      drafts.flush();
      typing.stop();
    },
  };
  const typing = useLineTyping(place);
  useListWriting(live, typing, state, sync, !readOnly && state.status === "up-to-date");

  const [first] = useState(() => (startsTyping && !readOnly ? lines.at(-1) : undefined));
  // biome-ignore lint/correctness/useExhaustiveDependencies: the caret waits once, as it opens.
  useEffect(() => {
    if (first === undefined) return;
    const end = first.text.length;
    typing.caretAt(first.id, { start: end, end });
  }, [first]);

  return { typing, editable: !readOnly };
}

function waitingAfter(entries: readonly DocumentEntry[]): WaitingTask {
  const last = entries.at(-1);
  const after = last ? (last.kind === "line" ? last.line.id : last.item.id) : null;
  return { line: { id: newId(), kind: "task", depth: 0, text: "" }, after };
}
