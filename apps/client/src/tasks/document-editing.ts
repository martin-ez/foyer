import { newId } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useEffect, useMemo, useRef, useState } from "react";
import { titleOf } from "../notebook/notes";
import type { Waits } from "../shell/layers";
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
import type { ListLive } from "./list-live";

/** Typing in the document of a task or an event: its lines, and what the keyboard and the tools
 *  around them do to them, saved as typing pauses or the caret leaves a line. */
export type DocumentEditing = {
  typing: LineTyping;
  /** Whether the document can be changed: not in an archived space. */
  editable: boolean;
};

/** Types in the document of `item` unless `readOnly`, an empty task's starting with a task line.
 *  `onOpen`, `onTick` and `onDate` open, tick and date the items under it. Where it `waits`, the
 *  caret waits as it opens: in a new task line after a task's lines, or in a new line of text. */
export function useDocumentEditing({
  item,
  state,
  sync,
  live,
  readOnly,
  waits,
  onOpen,
  onTick,
  onDate,
}: {
  item: Item;
  state: SyncState;
  sync: HouseholdSync;
  live: ListLive;
  readOnly: boolean;
  waits?: Waits;
  onOpen: (itemId: string) => void;
  onTick: (itemId: string) => void;
  onDate: (itemId: string) => void;
}): DocumentEditing {
  const { listLines, items } = state;
  const entries = useMemo(
    () => documentEntries(item.id, listLines.values(), items.values()),
    [item.id, listLines, items],
  );
  const [waiting, setWaiting] = useState<readonly WaitingTask[]>(() =>
    waitingAt(item, entries, waits),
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
      if (asMarkdown && line.kind === "task") {
        drafts.dropAll();
        write(lines.map((each) => (each.id === line.id ? line : each)));
        return;
      }
      drafts.type(line.id, asMarkdown ? markdownOf(line) : line.text);
      live.typed(line);
    },
    selected: live.selected,
    behind: (line) => {
      if (drafts.waits(line.id)) return false;
      if (line.id === descriptionLineId(item.id)) return item.description !== line.text;
      const stored = listLines.get(line.id);
      if (stored) return stored.markdown !== markdownOf(line);
      const task = items.get(line.id);
      return task?.kind === ItemKind.TASK && task.title !== line.text.trim();
    },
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

  const [first] = useState(() => {
    if (!waits || readOnly) return undefined;
    return waits.kind === "text" ? waiting[0]?.line : lines.at(-1);
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: the caret waits once, as it opens.
  useEffect(() => {
    if (first === undefined) return;
    const end = first.text.length;
    typing.caretAt(first.id, { start: end, end });
  }, [first]);

  return { typing, editable: !readOnly };
}

function waitingAt(
  item: Item,
  entries: readonly DocumentEntry[],
  waits: Waits | undefined,
): WaitingTask[] {
  const ids = entries.map((entry) => (entry.kind === "line" ? entry.line.id : entry.item.id));
  const opening = item.kind === ItemKind.EVENT ? descriptionLineId(item.id) : null;
  const end = ids.at(-1) ?? opening;
  if (waits?.kind === "text") {
    const after = waits.after !== null && ids.includes(waits.after) ? waits.after : end;
    return [{ line: { id: newId(), kind: "paragraph", depth: 0, text: "" }, after }];
  }
  if (waits?.kind !== "task" || item.kind !== ItemKind.TASK || entries.length === 0) return [];
  return [{ line: { id: newId(), kind: "task", depth: 0, text: "" }, after: end }];
}
