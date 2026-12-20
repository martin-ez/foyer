import { newId } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { LandsHere } from "../capture/landings";
import { Picture, ShareRing } from "../design/pictures";
import { colours, families, listLooks, listText, sizes, textStyle } from "../design/tokens";
import { takesHandwriting } from "../ink/field-handwriting";
import { pagesOfNote, titleOf } from "../notebook/notes";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { useCovered, useInFront, useViewSettled } from "../shell/in-front";
import { useOpenItem } from "../shell/layers";
import { Question } from "../shell/question";
import { useToday } from "../shell/today";
import { useTouchKeyboard } from "../shell/touch-keyboard";
import { BlockDrafts } from "../text/block-drafts";
import { wordsOf } from "../text/lifted-look";
import { blockKindOf, lineOf, markdownOf } from "../text/line-blocks";
import { slashQuery } from "../text/line-choices";
import { LineEditor, type LineLook, type LineLooks, type LineTuck } from "../text/line-editor";
import { type LinePlace, useLineTyping } from "../text/line-typing";
import { isHeading, type Line, type LineKind } from "../text/lines";
import { foldHeadings, headingFoldsOf, onFoldsChanged } from "./folds";
import { HeadingFold } from "./heading-fold";
import {
  daysTicked,
  doneBefore,
  foldLines,
  leftToDo,
  sectionEnd,
  unfoldedBy,
  unfoldLines,
} from "./heading-folds";
import { ChangeSheet } from "./item-sheets";
import {
  allDoneHeadings,
  hiddenDone,
  isItemLine,
  type ListWrite,
  listDocument,
  listedUnder,
  listRules,
  newTaskSpots,
  subtaskCounts,
  type WaitingLine,
  whatItemsHold,
  withHidden,
  withWaiting,
  writeList,
} from "./list-document";
import { ListOnLane, useListLive } from "./list-live";
import { SecondLine } from "./list-row";
import { ListSections } from "./list-sections";
import { currentOccurrence } from "./repeats";
import { type RowDetail, rowDetails } from "./row-details";
import { tickedSinceShown, whoTicked } from "./task-lists";
import { useTick } from "./ticking";
import { useTaskWords, WrittenTask } from "./written-task";

/** A space's list, named `name`, as one document read and typed in place: text, headings, tasks,
 *  and notes and events that open when tapped, then the space's notes and events to look up.
 *  Typing waits until the device is up to date, and an `archived` space never changes. Ticks keep
 *  their place, and the capture's tasks land on it. */
export function SpaceList({
  spaceId,
  name,
  archived,
  showDone,
}: {
  spaceId: string;
  name: string;
  archived: boolean;
  /** Unless it's set, done tasks are left off, counted at the foot with Show to lay them back for
   *  the visit; a task ticked while the list is looked at folds away once it's left or untouched. */
  showDone: boolean;
}) {
  const { state, sync, member } = useHousehold();
  const tick = useTick();
  const open = useOpenItem();
  const today = useToday();
  const inFront = useInFront();
  const covered = useCovered();
  const looking = inFront && !covered;
  const settled = useViewSettled();
  const keyboard = useTouchKeyboard();
  const editable = !archived && state.status === "up-to-date";
  const live = useListLive(spaceId, state, sync);

  const repeatingShown = useRef(new Map<string, Item>());
  const kept = inFront
    ? tickedSinceShown(repeatingShown.current, state.items, state.completions.values())
    : new Map<string, { item: Item; doneBy: string }>();
  const items = [...state.items.values()].map((item) => kept.get(item.id)?.item ?? item);
  const finished = whoTicked(state.items, state.completions.values());
  const ticked = new Map([
    ...finished,
    ...[...kept].map(([id, { doneBy }]) => [id, doneBy] as const),
  ]);
  const document = listDocument(spaceId, items, state.listLines.values());

  const hideable = hiddenDone(document, new Set(finished.keys()));
  const [revealed, setRevealed] = useState(false);
  const [revealedWith, setRevealedWith] = useState(showDone);
  if (revealed && (!inFront || revealedWith !== showDone)) setRevealed(false);
  if (revealedWith !== showDone) setRevealedWith(showDone);
  const hiding = !showDone && !revealed;
  const [lingering, setLingering] = useState(noIds);
  const [folding, setFolding] = useState(noIds);
  if ((!looking || !hiding) && (lingering.size > 0 || folding.size > 0)) {
    setLingering(noIds);
    setFolding(noIds);
  }
  const shownBefore = useRef(noIds);
  const [seen, setSeen] = useState({ hideable, hiding });
  if (seen.hiding !== hiding || !sameIds(seen.hideable, hideable)) {
    setSeen({ hideable, hiding });
    const newly = [...hideable].filter(
      (id) => shownBefore.current.has(id) && !(seen.hiding && seen.hideable.has(id)),
    );
    if (looking && hiding && state.status === "up-to-date" && newly.length > 0) {
      if (!seen.hiding && folding.size === 0) setFolding(new Set(newly));
      else setLingering(new Set([...lingering, ...newly]));
    }
  }
  const hidden = hiding
    ? new Set([...hideable].filter((id) => !lingering.has(id) && !folding.has(id)))
    : noIds;
  const allDone = hiding ? allDoneHeadings(document.lines, hidden) : noIds;
  useEffect(() => {
    const repeating = [...document.stored.values()].flatMap((at) =>
      at.kind === "item" && at.item.repeat !== "" ? [at.item] : [],
    );
    repeatingShown.current = new Map(inFront ? repeating.map((item) => [item.id, item]) : []);
  });
  const { items: allItems, completions, stickers, pages, listLines } = state;
  const holding = useMemo(
    () => whatItemsHold({ items: allItems, completions, stickers, pages, listLines }),
    [allItems, completions, stickers, pages, listLines],
  );
  const rules = listRules(document, holding);
  const [waiting, setWaiting] = useState<readonly WaitingLine[]>([]);
  const [firstId] = useState(newId);
  const [laidOut, setLaidOut] = useState(false);
  const folds = useSyncExternalStore(onFoldsChanged, () => headingFoldsOf(member.id));
  const [tuck, setTuck] = useState<LineTuck | null>(null);
  const tucks = useRef(0);
  const full = withWaiting(document.lines, waiting);
  const whole = full.filter(({ id }) => !hidden.has(id));
  const folded = tuck?.way === "away" ? without(folds.folded, tuck.under) : folds.folded;
  const foldedList = foldLines(whole, folded);
  const shown = foldedList.shown;
  useLayoutEffect(() => {
    shownBefore.current = new Set(shown.map(({ id }) => id));
  });
  const lines: readonly Line[] =
    shown.length > 0 ? shown : [{ id: firstId, kind: "paragraph", depth: 0, text: "" }];
  const left = leftToDo(full, (lineId) => ticked.has(lineId));
  const [asking, setAsking] = useState<ListWrite | null>(null);
  const [changing, setChanging] = useState<string | null>(null);

  const drafts = useMemo(
    () =>
      new BlockDrafts((lineId, typed) => {
        const now = sync.getState();
        const line = now.listLines.get(lineId);
        if (line) {
          if (line.markdown !== typed) {
            sync.editList(spaceId, [{ kind: "editLine", lineId, markdown: typed }]);
          }
          return;
        }
        const item = now.items.get(lineId);
        const title = typed.trim();
        if (item && title !== "" && item.title !== title) {
          sync.editList(spaceId, [{ kind: "retitle", itemId: lineId, title }]);
        }
      }),
    [sync, spaceId],
  );
  useEffect(() => () => drafts.flush(), [drafts]);

  const apply = (written: ListWrite) => {
    drafts.dropAll();
    sync.editList(spaceId, written.edits);
    setWaiting(written.waiting);
  };
  const write = (next: readonly Line[]) => {
    touched();
    const all = unfoldLines(next, foldedList, lines);
    const opened = unfoldedBy(all, folded, foldedList);
    if (opened.length > 0) foldHeadings(member.id, { unfold: opened });
    const written = writeList(document, withHidden(document, all, hidden), holding);
    if (written.losing.length > 0) setAsking(written);
    else apply(written);
  };
  const stored = (lineId: string) => {
    const at = document.stored.get(lineId);
    return at?.kind === "item" ? at.item : undefined;
  };

  const writeIn = (lineId: string) => {
    const listed = listedUnder(lines, lineId);
    const parent = listed ? stored(listed.parentId) : undefined;
    if (!listed || !parent || parent.kind === ItemKind.NOTE) return;
    const at = typing.lines.findIndex(({ id }) => id === lineId);
    const line = typing.lines[at];
    const holds = (typing.lines[at + 1]?.depth ?? 0) > (line?.depth ?? 0);
    if (line && !holds && (line.text.trim() === "" || slashQuery(line.text) !== null)) {
      typing.remove(lineId);
    }
    drafts.flush();
    typing.stop();
    Keyboard.dismiss();
    open(parent.id, { kind: "text", after: listed.after });
  };

  const place: LinePlace = {
    rules,
    lines,
    editable,
    held: live.held,
    under: (lineId) => {
      const listed = listedUnder(lines, lineId);
      if (!listed) return null;
      const parent = stored(listed.parentId);
      const kind = parent?.kind ?? ItemKind.TASK;
      const named = kind === ItemKind.EVENT ? "event" : kind === ItemKind.NOTE ? "note" : "task";
      const writes = parent !== undefined && kind !== ItemKind.NOTE;
      return {
        heading: `Under ${named === "event" ? "an" : "a"} ${named}`,
        note: `Text and headings go ${kind === ItemKind.NOTE ? "on its pages" : "in its document"}`,
        extras: writes
          ? [
              {
                name: `Open the ${named} to write`,
                picture: "next",
                shortcut: { key: "open", said: "⌘ Return" },
                act: () => writeIn(lineId),
              },
            ]
          : [],
      };
    },
    write,
    type: (line) => {
      touched();
      const at = document.stored.get(line.id);
      const same = at && (at.kind === "item") === isItemLine(line.kind);
      if (!at || !same) {
        write(lines.map((each) => (each.id === line.id ? line : each)));
        return;
      }
      drafts.type(line.id, at.kind === "line" ? markdownOf(line) : line.text);
      live.typed(line);
    },
    selected: live.selected,
    behind: (line) => {
      if (drafts.waits(line.id)) return false;
      const at = document.stored.get(line.id);
      if (at?.kind === "line") return at.line.markdown !== markdownOf(line);
      return at?.kind === "item" && at.item.title !== line.text.trim();
    },
    leave: (lineId) => {
      drafts.leave(lineId);
      setWaiting((were) => {
        const still = were.filter(({ line }) => line.id !== lineId);
        return still.length === were.length ? were : still;
      });
    },
    tick: archived
      ? undefined
      : (lineId) => {
          if (!stored(lineId)) return;
          touched();
          const was = kept.get(lineId)?.item;
          tick(lineId, !ticked.has(lineId), was ? currentOccurrence(was) : undefined);
        },
    open: (lineId) => {
      if (!stored(lineId)) {
        writeIn(lineId);
        return;
      }
      drafts.flush();
      typing.stop();
      Keyboard.dismiss();
      open(lineId);
    },
    date: (lineId) => {
      if (stored(lineId)) setChanging(lineId);
    },
    carried: (lineId) => stored(lineId) ?? null,
    finish: () => {
      drafts.flush();
      typing.stop();
      Keyboard.dismiss();
    },
  };
  const typing = useLineTyping(place);

  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const foldIdle = useRef(() => {});
  foldIdle.current = () => {
    if (lingering.size === 0) return;
    if (folding.size > 0) {
      touched();
      return;
    }
    const waiting = (id: string) => id === typing.caretLineId && hideable.has(id);
    setLingering(new Set([...lingering].filter(waiting)));
    const shutting = [...lingering].filter((id) => !waiting(id) && hideable.has(id));
    if (shutting.length > 0) setFolding(new Set(shutting));
  };
  function touched() {
    clearTimeout(idle.current);
    if (lingering.size === 0) return;
    idle.current = setTimeout(() => foldIdle.current(), lingersForMs);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: a task ticked starts the wait again.
  useEffect(() => touched(), [lingering]);
  useEffect(() => () => clearTimeout(idle.current), []);

  const headingsNow = () => {
    const now = sync.getState();
    if (now.status !== "up-to-date") return undefined;
    const kept = [...now.listLines.values()].filter(({ id, markdown }) =>
      isHeading(lineOf({ id, markdown }).kind),
    );
    return new Set(kept.map(({ id }) => id));
  };
  const fold = (headingId: string) => {
    tucks.current += 1;
    const serial = tucks.current;
    const unfolding = folds.folded.has(headingId);
    const after = unfolding ? foldLines(whole, without(folds.folded, headingId)).shown : lines;
    const at = after.findIndex(({ id }) => id === headingId);
    const section = at < 0 ? [] : after.slice(at + 1, sectionEnd(after, at));
    if (!unfolding && section.some(({ id }) => id === typing.caretLineId)) {
      const heading = after[at];
      const end = heading?.text.length ?? 0;
      typing.caretAt(headingId, { start: end, end });
    }
    const way = unfolding ? "out" : "away";
    const ids = new Set(section.map(({ id }) => id));
    setTuck(ids.size > 0 ? { under: headingId, lines: ids, way, serial } : null);
    foldHeadings(
      member.id,
      unfolding ? { unfold: [headingId] } : { fold: [headingId] },
      headingsNow(),
    );
  };

  const looked = useRef(false);
  useLayoutEffect(() => {
    const looking = inFront && looked.current;
    if (inFront) looked.current = true;
    if (looking || state.status !== "up-to-date") return;
    if (![...left.values()].some(({ open }) => open === 0)) return;
    const days = daysTicked(state.items, state.completions.values());
    const done = doneBefore(full, (lineId) => days.get(lineId) ?? null, today);
    const due = new Map([...done].filter(([id, day]) => folds.themselves.get(id) !== day));
    if (due.size > 0) foldHeadings(member.id, { fold: [...due.keys()], themselves: due });
  });

  const begun = useRef(false);
  useEffect(() => {
    if (begun.current || !editable || !settled || !laidOut) return;
    begun.current = true;
    if (document.lines.length === 0) typing.caretAt(firstId, { start: 0, end: 0 });
  });

  const spots = keyboard > 0 || !editable ? [] : newTaskSpots(shown);
  const addTask = (after: string | null) => {
    const line: Line = { id: newId(), kind: "task", depth: 0, text: "" };
    setWaiting((were) => [...were, { line, after }]);
    typing.caretAt(line.id, { start: 0, end: 0 });
  };
  const writeTask = (after: string | null, words: string, typingIn: boolean) => {
    if (!editable) return;
    if (words === "") {
      if (typingIn) addTask(after);
      return;
    }
    const task: Line = { id: newId(), kind: "task", depth: 0, text: words };
    if (!rules.fits(task)) return;
    write(withWaiting(shown.length > 0 ? typing.lines : [], [{ line: task, after }]));
    if (typingIn) typing.caretAt(task.id, { start: words.length, end: words.length });
  };
  const counts = subtaskCounts(document, (itemId) => ticked.has(itemId));
  const below = (line: Line): ReactNode => {
    const item = stored(line.id);
    if (item?.kind === ItemKind.NOTE) {
      const pages = pagesOfNote(item.id, state.pages.values()).length;
      return (
        <SecondLine
          details={[{ text: "Note" }, { text: pages === 1 ? "1 page" : `${pages} pages` }]}
        />
      );
    }
    const details = item ? rowDetails(item, { today }) : [];
    const count = item?.kind === ItemKind.TASK ? counts.get(item.id) : undefined;
    if (!item || (details.length === 0 && !count)) return null;
    const shown = count ? <SubtasksThenDetails count={count} details={details} /> : null;
    if (details.length === 0) return shown;
    const said = details.map(({ text }) => text);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[...(count ? [subtasksSaid(count)] : []), ...said].join(", ")}
        accessibilityHint="Opens its details, to change them"
        disabled={archived}
        onPress={() => setChanging(item.id)}
      >
        {shown ?? <SecondLine details={details} />}
      </Pressable>
    );
  };
  const changed = changing === null ? undefined : state.items.get(changing);

  return (
    <View
      style={styles.list}
      onLayout={
        laidOut
          ? undefined
          : ({ nativeEvent }) => {
              if (nativeEvent.layout.height > 0) setLaidOut(true);
            }
      }
      onStartShouldSetResponderCapture={() => {
        touched();
        return false;
      }}
    >
      <ListOnLane live={live} typing={typing} state={state} sync={sync} editable={editable} />
      <View role="list" aria-label={name}>
        <LineEditor
          typing={typing}
          listed
          handwriting
          looks={looks}
          editable={editable}
          writers={live.writers}
          live={live.live}
          folding={folding}
          onFolded={() => setFolding(noIds)}
          foot={
            hidden.size > 0 ? (
              <HiddenFoot count={hidden.size} onShow={() => setRevealed(true)} />
            ) : undefined
          }
          doneBy={(lineId) => {
            const by = ticked.get(lineId);
            if (by === undefined) return null;
            return by === "" ? colours.black : memberColour(by, state.members);
          }}
          more={(lineId) => document.inside.has(lineId)}
          below={below}
          after={(line) =>
            spots.includes(line.id) ? (
              <NewTask
                onAdd={() => addTask(line.id)}
                onWritten={(words, typingIn) => writeTask(line.id, words, typingIn)}
              />
            ) : null
          }
          beside={(line, near) => {
            if (!isHeading(line.kind)) return null;
            const isFolded = folds.folded.has(line.id);
            return (
              <HeadingFold
                title={line.text}
                folded={isFolded}
                left={left.get(line.id)}
                shown={isFolded || near || allDone.has(line.id)}
                onFold={() => fold(line.id)}
              />
            );
          }}
          tuck={tuck}
          onTucked={(serial) => setTuck((was) => (was?.serial === serial ? null : was))}
          around={(line, shown, raised) => (
            <LandsHere
              itemId={line.id}
              above={raised}
              wash={memberColour(state.items.get(line.id)?.createdBy ?? "", state.members)}
              gap={0}
            >
              {shown}
            </LandsHere>
          )}
          placeholder="Write a task, a note to the household, or # for a heading."
        />
      </View>
      {takesHandwriting ? (
        <WrittenBelow
          writable={editable}
          onWritten={(words, typingIn) => writeTask(shown.at(-1)?.id ?? null, words, typingIn)}
        />
      ) : null}
      <ListSections spaceId={spaceId} />
      {asking ? (
        <Question
          question={
            asking.losing.length === 1
              ? `Delete “${titleOf(asking.losing[0] as Item)}”?`
              : `Delete ${asking.losing.length} items?`
          }
          detail={
            asking.losing.length === 1
              ? "What it holds goes with it: its details, pages and anything under it."
              : "What they hold goes with them: their details, pages and anything under them."
          }
          keep={{ title: "Cancel", onPress: () => setAsking(null) }}
          go={{
            title: "Delete",
            onPress: () => {
              apply(asking);
              setAsking(null);
            },
          }}
        />
      ) : null}
      {changed ? (
        <ChangeSheet
          item={changed}
          changing="details"
          onClose={() => setChanging(null)}
          onDeleted={() => setChanging(null)}
        />
      ) : null}
    </View>
  );
}

function HiddenFoot({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === 1 ? "Show the done task" : `Show the ${count} done tasks`}
      onPress={onShow}
      style={styles.hidden}
    >
      <View style={styles.tick}>
        <Picture picture="tick" size={sizes.mark.small} colour={colours.outline} />
      </View>
      <Text style={styles.hiddenWords}>
        {count} done, hidden · <Text style={styles.show}>Show</Text>
      </Text>
    </Pressable>
  );
}

function sameIds(one: ReadonlySet<string>, other: ReadonlySet<string>): boolean {
  return one.size === other.size && [...one].every((id) => other.has(id));
}

const lingersForMs = 4_000;
const noIds: ReadonlySet<string> = new Set();

function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (!ids.has(id)) return ids;
  const rest = new Set(ids);
  rest.delete(id);
  return rest;
}

function SubtasksThenDetails({
  count,
  details,
}: {
  count: { done: number; all: number };
  details: readonly RowDetail[];
}) {
  const { ring, done, track } = listText.subtasks;
  return (
    <View accessible accessibilityLabel={subtasksSaid(count)} style={styles.subtasks}>
      <ShareRing share={count.done / count.all} size={ring} colour={done} track={track} />
      <SecondLine details={[{ text: `${count.done} of ${count.all}` }, ...details]} />
    </View>
  );
}

function subtasksSaid({ done, all }: { done: number; all: number }): string {
  return `${done} of ${all} subtasks done`;
}

function NewTask({
  onAdd,
  onWritten,
}: {
  onAdd: () => void;
  onWritten: (words: string, typing: boolean) => void;
}) {
  const writing = useTaskWords({ onWritten, onTap: onAdd });
  return (
    <Pressable
      accessibilityRole="button"
      onPressIn={() => writing.touched()}
      onPress={() => writing.tapped()}
      style={styles.newTask}
    >
      <WrittenTask
        writing={writing}
        writable
        look={itemWords}
        ring={listText.ring}
        column={listText.step}
        height={itemLook.lineHeight}
        mark={
          <View style={styles.plus}>
            <Picture picture="add" size={sizes.mark.small} colour={colours.outline} />
          </View>
        }
      >
        <Text style={styles.newTaskWords}>New task</Text>
      </WrittenTask>
    </Pressable>
  );
}

function WrittenBelow({
  writable,
  onWritten,
}: {
  writable: boolean;
  onWritten: (words: string, typing: boolean) => void;
}) {
  const writing = useTaskWords({ onWritten });
  return (
    <Pressable
      accessible={false}
      aria-hidden
      onPressIn={() => writing.touched()}
      onPress={() => writing.tapped()}
      style={styles.below}
    >
      <WrittenTask
        writing={writing}
        writable={writable}
        look={itemWords}
        ring={listText.ring}
        column={listText.step}
        height={itemLook.lineHeight}
        fills
      />
    </Pressable>
  );
}

function lookOf(kind: LineKind): LineLook {
  const { look, above, below } = listLooks[isItemLine(kind) ? "item" : blockKindOf(kind)];
  const style = textStyle(look);
  return {
    size: look.size,
    lineHeight: Math.round(look.size * (look.lineHeight ?? 1)),
    bold: false,
    above,
    below,
    drop: 0,
    family: style.fontFamily,
    weight: style.fontWeight,
    colour: typeof style.color === "string" ? style.color : undefined,
    letterSpacing: style.letterSpacing,
    capitals: look.capitals,
  };
}

const looks: LineLooks = {
  of: lookOf,
  colour: colours.black,
  family: families.typed,
  step: listText.step,
  marker: listText.step,
  ring: listText.ring,
  thread: { ...listText.thread, threaded: isItemLine },
  paper: colours.surface,
};

const itemLook = lookOf("task");
const itemWords = wordsOf(itemLook, looks, false);

const styles = StyleSheet.create({
  list: { flexGrow: 1 },
  newTask: {
    paddingTop: listText.newTask.above,
    paddingBottom: listText.newTask.below,
  },
  below: {
    flexGrow: 1,
    minHeight: 2 * sizes.touchTarget,
    paddingTop: listLooks.item.above,
  },
  plus: { paddingLeft: (listText.ring - sizes.mark.small) / 2 },
  subtasks: { flexDirection: "row", alignItems: "center", gap: listText.subtasks.gap },
  newTaskWords: textStyle(listText.newTask.look),
  hidden: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingTop: listText.hidden.above,
    paddingBottom: listText.hidden.below,
  },
  tick: { width: listText.step, paddingLeft: (listText.ring - sizes.mark.small) / 2 },
  hiddenWords: textStyle(listText.hidden.look),
  show: { textDecorationLine: "underline" },
});
