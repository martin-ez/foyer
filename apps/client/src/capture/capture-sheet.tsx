import { limitItemDescription, limitItemTitle, newId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  type HostInstance,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type TextInput,
  type TextInputKeyPressEvent,
  View,
} from "react-native";
import { countsByDay } from "../calendar/day-stickers";
import { useLastEventSpace } from "../calendar/event-editor";
import { type EventTimeDraft, nextHourDraft, timeFromDraft } from "../calendar/events";
import { keepLastSpace } from "../calendar/last-space";
import { Button, Chip, PictureButton, SendButton } from "../design/buttons";
import { Field } from "../design/field";
import { moveAt, reducingMotion } from "../design/motion";
import { Picture, type PictureName } from "../design/pictures";
import { text, textState, unseen, useLayout } from "../design/styles";
import { boxShadow, colours, depth, lines, paces, radii, sizes, spacing } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { CaptureStart } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { useGrowFrom, useOpenCapturedNote, useOpenFrom, useOpenItem } from "../shell/layers";
import { Question } from "../shell/question";
import { Sheet } from "../shell/sheets";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import { describeRepeat } from "../tasks/repeats";
import {
  addedSeveralTo,
  addedTo,
  type CaptureKind,
  captureSpace,
  captureSpaces,
  datedFor,
  eventWhenChip,
  spaceName,
  startingWhen,
  type TaskWhen,
  taskWhenChip,
  whenProblem,
} from "./capture-start";
import { type SpaceChip, useLandings } from "./landings";
import { listenForPastes } from "./pastes";
import { addedQuickly, asOneLine, changedBetween, listedLines, pastedLines } from "./sending";
import { EventWhenPanel, TaskWhenPanel } from "./when-panel";

const kinds: Record<CaptureKind, { title: string; picture: PictureName; writes: string }> = {
  task: { title: "Task", picture: "task", writes: "Capture a task" },
  note: { title: "Note", picture: "note", writes: "Capture a note" },
  event: { title: "Event", picture: "ticket", writes: "Capture an event" },
};
const kindsInOrder: CaptureKind[] = ["task", "note", "event"];

type OnTheLine = Exclude<CaptureKind, "note">;

const useNativeDriver = Platform.OS !== "web";

type Opened = "kinds" | "spaces" | "when";

type Picked = { from: CaptureStart; spaceId?: string; when?: TaskWhen; event?: EventTimeDraft };

type Added = { itemIds: readonly string[]; kind: OnTheLine; said: string };

type Pasted = { lines: readonly string[]; before: string; after: string };

const sent = sizes.captureSheet.sent;

/** The capture, on a sheet: a kind, a line that is only ever the title, and a send button, as
 *  Return, or held, as ⌘Return, to add and open. Chips say where it goes and when; once added, a
 *  line says where it went, with Open. Picking Note opens the note's own page, titled with it. */
export function CaptureSheet({ start, onClose }: { start: CaptureStart; onClose: () => void }) {
  const { state, sync } = useHousehold();
  const openCapturedNote = useOpenCapturedNote();
  const growFrom = useGrowFrom();
  const openItem = useOpenItem();
  const landings = useLandings();
  const today = useToday();
  const [kind, setKind] = useState<OnTheLine>("task");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [details, setDetails] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [picked, setPicked] = useState<Picked>({ from: start });
  const [added, setAdded] = useState<Added | null>(null);
  const [sentAny, setSentAny] = useState(false);
  const [inChip, setInChip] = useState<ReadonlyMap<string, number>>(new Map());
  const [pasted, setPasted] = useState<Pasted | null>(null);
  const [openedAt] = useState(() => new Date());
  const [dip] = useState(() => new Animated.Value(0));
  const [opening, setOpening] = useState<string | null>(null);
  const aside = useOpenFrom(opening ?? "", false) && opening !== null;
  const wasAside = useRef(false);
  const lastSent = useRef<number | null>(null);
  const lastLanded = useRef<string | null>(null);
  const lastEvent = useLastEventSpace(kind === "event");
  const { wide } = useLayout();
  const counts = useMemo(
    () => countsByDay(state.items.values(), state.stickers.values()),
    [state.items, state.stickers],
  );
  const line = useRef<ComponentRef<typeof TextInput>>(null);
  const detailsLine = useRef<ComponentRef<typeof TextInput>>(null);
  const sheetBox = useRef<HostInstance>(null);
  const chipBox = useRef<HostInstance>(null);
  const slimLine = useRef<HostInstance>(null);
  const kindNow = useRef(kind);
  kindNow.current = kind;
  const lineRef = useCallback((input: ComponentRef<typeof TextInput> | null) => {
    line.current = input;
    if (!input) return;
    const stop = listenForPastes(input, (text, before, after) => {
      const lines = pastedLines(text);
      if (kindNow.current !== "task" || lines.length < 2) return false;
      setPasted({ lines, before, after });
      return true;
    });
    return () => {
      stop();
      line.current = null;
    };
  }, []);

  useEffect(() => {
    if (aside) {
      wasAside.current = true;
      return;
    }
    if (!wasAside.current) return;
    wasAside.current = false;
    setOpening(null);
    setAdded(null);
    line.current?.focus();
  }, [aside]);
  useEffect(
    () => () => {
      if (landings && lastLanded.current) landings.lingers(lastLanded.current);
    },
    [landings],
  );

  const now = picked.from === start ? picked : { from: start };
  const inbox = state.spaces.find(({ kind }) => kind === SpaceKind.INBOX);
  const space = captureSpace(kind, start, state.spaces, now.spaceId, lastEvent);
  const when = now.when ?? startingWhen(start);
  const event = now.event ?? nextHourDraft(openedAt, datedFor(when)?.date);
  const eventTime = timeFromDraft(event);
  const timeProblem =
    kind === "task"
      ? whenProblem(when)
      : kind === "event" && "problem" in eventTime
        ? eventTime.problem
        : null;
  const spaceProblem = !inbox
    ? "Waiting for the household's spaces…"
    : kind === "event" && !space
      ? "Events go in spaces with a Google calendar."
      : null;
  const blocked =
    !space || timeProblem !== null || spaceProblem !== null || sync.titleProblem(title) !== null;
  const written = title !== "";
  const whenSaid = kind === "task" ? taskWhenChip(when, today) : eventWhenChip(event, today);
  const shows = {
    space:
      space !== null &&
      (written ||
        sentAny ||
        kind === "event" ||
        space.kind !== SpaceKind.INBOX ||
        now.spaceId !== undefined),
    when: written || whenSaid !== null || now.when !== undefined,
    details: written || details || description !== "",
  };
  const repeats = kind === "task" && when.repeat.rule !== null && datedFor(when) !== null;
  const choice = kinds[kind];
  const countedIn = space ? (inChip.get(space.id) ?? 0) : 0;

  const focusLine = () => line.current?.focus();
  const pick = (more: Omit<Picked, "from">) => setPicked({ ...now, ...more, from: start });
  const toggle = (which: Opened) => setOpened(opened === which ? null : which);
  const toggleWhen = () => {
    if (opened === "when") {
      setOpened(null);
      focusLine();
      return;
    }
    setOpened("when");
    if (wide) return;
    line.current?.blur();
    detailsLine.current?.blur();
    Keyboard.dismiss();
  };
  const closeWhenOnPhone = () => {
    if (!wide && opened === "when") setOpened(null);
  };
  const countInto =
    (spaceId: string) =>
    (by: 1 | -1): void => {
      setInChip((was) => new Map(was).set(spaceId, Math.max(0, (was.get(spaceId) ?? 0) + by)));
      if (reducingMotion()) return;
      dip.stopAnimation();
      dip.setValue(0);
      Animated.sequence([
        moveAt(dip, 1, paces.touch, useNativeDriver),
        moveAt(dip, 0, paces.settle, useNativeDriver),
      ]).start();
    };
  const chipOf = (spaceId: string): SpaceChip => ({
    measure: (then) => {
      const chip = chipBox.current;
      if (!chip) {
        then(null);
        return;
      }
      chip.measureInWindow((left, top, width, height) =>
        then(width > 0 ? { left, top, width, height } : null),
      );
    },
    count: countInto(spaceId),
  });
  const send = (
    itemIds: readonly string[],
    titles: readonly string[],
    spaceId: string,
    opens = false,
  ) => {
    const at = Date.now();
    const quickly = opens || itemIds.length > 1 || addedQuickly(at, lastSent.current);
    lastSent.current = at;
    lastLanded.current = itemIds.length === 1 ? (itemIds[0] ?? null) : null;
    setSentAny(true);
    if (!landings) return;
    const chip = chipOf(spaceId);
    itemIds.forEach((itemId, index) => {
      landings.send({ itemId, title: titles[index] ?? "", quickly, chip });
    });
    measure(sheetBox.current, (sheet) =>
      measure(line.current, (words) => {
        for (const itemId of itemIds) landings.measured(itemId, words, sheet);
      }),
    );
  };
  const openNote = () => {
    const into = captureSpace("note", start, state.spaces, now.spaceId);
    if (!into) return;
    let noteId: string;
    if (title.trim() !== "" && sync.titleProblem(title, ItemKind.NOTE) === null) {
      noteId = sync.addNote(into.id, title);
    } else {
      noteId = newId();
      sync.startFreshNote({ noteId, spaceId: into.id });
    }
    measure(sheetBox.current, (box) => {
      if (box) growFrom({ box, key: `capture ${noteId}` });
      openCapturedNote(into.id, noteId);
      onClose();
    });
  };
  const add = (opens = false): string | null => {
    if (!space || blocked || title.trim() === "") return null;
    let itemId: string;
    if (kind === "event") {
      if ("problem" in eventTime) return null;
      void keepLastSpace("event", space.id);
      itemId = sync.addEvent(space.id, { title, description, time: eventTime });
      setSentAny(true);
    } else {
      itemId = sync.addTask(space.id, title, {
        ...datedFor(when),
        words: description,
        repeat: when.repeat,
      });
      send([itemId], [title.trim()], space.id, opens);
    }
    setAdded({ itemIds: [itemId], kind, said: addedTo(title, space) });
    setTitle("");
    setDescription("");
    setDetails(false);
    setOpened(null);
    focusLine();
    return itemId;
  };
  const openAdded = (itemId: string, from: Pick<HostInstance, "measureInWindow"> | null) => {
    const key = `capture ${itemId}`;
    const open = (into: Box | null) =>
      measure(from, (box) => {
        if (!box) {
          onClose();
          openItem(itemId);
          return;
        }
        growFrom({ box, key, into });
        setOpening(key);
        openItem(itemId, { kind: "task" });
      });
    if (landings) landings.rowOf(itemId, open);
    else open(null);
  };
  const addAndOpen = () => {
    const itemId = add(true);
    if (itemId) openAdded(itemId, line.current);
  };
  const keepAsOne = () => {
    if (!pasted) return;
    setTitle(limitItemTitle(pasted.before + asOneLine(pasted.lines) + pasted.after));
    setAdded(null);
    setPasted(null);
    focusLine();
  };
  const addPasted = () => {
    if (!pasted || !space || timeProblem !== null || spaceProblem !== null) {
      keepAsOne();
      return;
    }
    const titles = pasted.lines.map(limitItemTitle);
    const itemIds = sync.addTasks(space.id, titles, { ...datedFor(when), repeat: when.repeat });
    send(itemIds, titles, space.id);
    setAdded({ itemIds, kind: "task", said: addedSeveralTo(itemIds.length, space) });
    setTitle(limitItemTitle(pasted.before + pasted.after));
    setPasted(null);
    focusLine();
  };
  const undo = () => {
    if (!added) return;
    const { itemIds } = added;
    if (added.kind === "event") {
      for (const itemId of itemIds) if (state.items.has(itemId)) sync.deleteEvent(itemId);
    } else {
      const remove = () => sync.deleteTasks(itemIds);
      if (landings) landings.takeBack(itemIds, remove);
      else remove();
    }
    lastLanded.current = null;
    setAdded(null);
    focusLine();
  };
  const typed = (now: string) => {
    if (!/[\r\n]/.test(now)) return now;
    const { before, between, after } = changedBetween(title, now);
    const lines = pastedLines(between);
    if (kind === "task" && lines.length > 1) {
      setPasted({ lines, before, after });
      return null;
    }
    return before + asOneLine(lines) + after;
  };
  const keyPressed = (event: TextInputKeyPressEvent) => {
    const { key } = event.nativeEvent;
    if (key === "Enter" && withCommand(event.nativeEvent)) {
      event.preventDefault();
      addAndOpen();
      return;
    }
    if (key !== "Escape") return;
    if (opened) setOpened(null);
    else onClose();
  };

  const whenPanel =
    kind === "task" ? (
      <View style={wide ? styles.whenInline : styles.whenBelow}>
        <TaskWhenPanel
          when={when}
          today={today}
          counts={counts}
          onChange={(changed) => pick({ when: changed })}
        />
      </View>
    ) : (
      <View style={wide ? styles.whenInline : styles.whenBelow}>
        <EventWhenPanel
          draft={event}
          today={today}
          counts={counts}
          onChange={(changed) => pick({ event: changed })}
        />
      </View>
    );

  const capture = (
    <Sheet
      label="Capture"
      width="capture"
      besideCloses
      aside={aside}
      onClose={onClose}
      above={
        opened === "kinds" ? (
          <KindsMenu
            kind={kind}
            onChoose={(chosen) => {
              setOpened(null);
              if (chosen === "note") {
                openNote();
                return;
              }
              setKind(chosen);
              focusLine();
            }}
          />
        ) : null
      }
      below={opened === "when" && !wide ? whenPanel : null}
    >
      <View ref={sheetBox} style={styles.capture}>
        <View style={styles.line}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Kind: ${choice.title}`}
            aria-expanded={opened === "kinds"}
            onPress={() => toggle("kinds")}
            style={[styles.kind, opened === "kinds" ? styles.kindOpen : null]}
          >
            <Picture picture={choice.picture} size={sizes.icon.small} colour={colours.strong} />
            <View style={styles.chevron}>
              <Picture
                picture="down"
                size={sizes.captureSheet.kind.chevron}
                colour={colours.faint}
              />
            </View>
          </Pressable>
          <Field
            ref={lineRef}
            label="Title"
            labelHidden
            plain
            look="capture"
            style={styles.title}
            value={title}
            onChangeText={(changed) => {
              const now = typed(changed);
              if (now === null) return;
              setTitle(limitItemTitle(now));
              setAdded(null);
            }}
            onKeyPress={keyPressed}
            onFocus={closeWhenOnPhone}
            onSubmitEditing={() => add()}
            submitBehavior="submit"
            blurOnSubmit={false}
            autoFocus
            placeholder={choice.writes}
          />
          <SendButton
            label="Add"
            disabled={blocked || title.trim() === ""}
            onPress={() => add()}
            held={{ label: "Add and open", onHold: addAndOpen }}
          />
        </View>
        {details ? (
          <Field
            ref={detailsLine}
            label="Details"
            labelHidden
            plain
            look="note"
            style={styles.details}
            value={description}
            onChangeText={(typed) => setDescription(limitItemDescription(typed))}
            onKeyPress={keyPressed}
            onFocus={closeWhenOnPhone}
            onSubmitEditing={() => add()}
            submitBehavior="submit"
            blurOnSubmit={false}
            placeholder="Details"
          />
        ) : null}
        {opened === "spaces" ? (
          <View
            style={styles.chips}
            accessibilityRole="radiogroup"
            accessibilityLabel="Where it goes"
          >
            {captureSpaces(kind, state.spaces).map((each) => (
              <Chip
                key={each.id}
                title={spaceName(each)}
                label={spaceName(each)}
                before={<SpaceTab colour={each.colour} />}
                chosen={each.id === space?.id}
                onPress={() => {
                  pick({ spaceId: each.id });
                  setOpened(null);
                  focusLine();
                }}
              />
            ))}
          </View>
        ) : shows.space || shows.when || shows.details ? (
          <View style={styles.chips}>
            {shows.space && space ? (
              <FadeIn>
                <Animated.View
                  ref={chipBox}
                  style={{
                    transform: [
                      {
                        translateY: dip.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, sent.dip],
                        }),
                      },
                    ],
                  }}
                >
                  <Chip
                    title={spaceName(space)}
                    label={`Where it goes: ${spaceName(space)}${countedIn ? `, ${countedIn} added here` : ""}`}
                    before={<SpaceTab colour={space.colour} />}
                    counted={
                      countedIn ? (
                        <Animated.Text
                          style={[
                            text.tag,
                            {
                              transform: [
                                {
                                  scale: dip.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [1, sent.grow],
                                  }),
                                },
                              ],
                            },
                          ]}
                        >
                          +{countedIn}
                        </Animated.Text>
                      ) : null
                    }
                    onPress={() => toggle("spaces")}
                  />
                </Animated.View>
              </FadeIn>
            ) : null}
            {shows.when ? (
              <FadeIn>
                <Chip
                  title={whenSaid ?? "Date"}
                  label={`When: ${whenSaid ?? "no date"}${repeats ? `, ${describeRepeat(when.repeat)}` : ""}`}
                  picture="calendar"
                  after={repeats ? "repeat" : undefined}
                  faint={whenSaid === null}
                  expanded={opened === "when"}
                  onPress={toggleWhen}
                />
              </FadeIn>
            ) : null}
            {shows.details ? (
              <FadeIn>
                <PictureButton
                  label="Details"
                  picture="details"
                  small
                  expanded={details}
                  onPress={() => {
                    setDetails(!details);
                    if (!details) setTimeout(() => detailsLine.current?.focus());
                  }}
                />
              </FadeIn>
            ) : null}
          </View>
        ) : null}
        {opened === "when" && wide ? whenPanel : null}
        {(spaceProblem ?? timeProblem) ? (
          <Text style={[text.detail, kind === "event" || timeProblem ? textState.alert : null]}>
            {spaceProblem ?? timeProblem}
          </Text>
        ) : null}
        <View ref={slimLine} style={added ? styles.added : null}>
          <Text
            style={added ? [text.message, styles.said] : unseen}
            role="status"
            accessibilityLiveRegion="polite"
            numberOfLines={1}
          >
            {added?.said ?? ""}
          </Text>
          {added ? (
            <>
              {added.itemIds.length === 1 ? (
                <Button
                  title="Open"
                  look="bare"
                  small
                  onPress={() => openAdded(added.itemIds[0] ?? "", slimLine.current)}
                />
              ) : null}
              <Button title="Undo" look="bare" small onPress={undo} />
            </>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
  return (
    <>
      {capture}
      {pasted && space ? (
        <Question
          question={`Add ${pasted.lines.length} tasks to ${spaceName(space)}?`}
          detail={listedLines(pasted.lines)}
          keep={{ title: "Keep it as one", onPress: keepAsOne }}
          go={{ title: `Add ${pasted.lines.length} tasks`, onPress: addPasted }}
        />
      ) : null}
    </>
  );
}

function measure(
  view: Pick<HostInstance, "measureInWindow"> | null,
  then: (box: Box | null) => void,
) {
  if (!view) {
    then(null);
    return;
  }
  view.measureInWindow((left, top, width, height) =>
    then(width > 0 || height > 0 ? { left, top, width, height } : null),
  );
}

function withCommand(key: object): boolean {
  return ("metaKey" in key && key.metaKey === true) || ("ctrlKey" in key && key.ctrlKey === true);
}

function KindsMenu({
  kind,
  onChoose,
}: {
  kind: CaptureKind;
  onChoose: (kind: CaptureKind) => void;
}) {
  return (
    <View style={styles.menu} accessibilityRole="radiogroup" accessibilityLabel="Kind">
      {kindsInOrder.map((each) => {
        const { title, picture } = kinds[each];
        const chosen = each === kind;
        return (
          <Pressable
            key={each}
            accessibilityRole="radio"
            aria-checked={chosen}
            accessibilityLabel={title}
            onPress={() => onChoose(each)}
            style={({ pressed }) => [styles.menuItem, pressed ? styles.menuPressed : null]}
          >
            <Picture picture={picture} size={sizes.icon.small} colour={colours.strong} />
            <Text style={[text.entry, styles.menuTitle, chosen ? textState.chosen : null]}>
              {title}
            </Text>
            {chosen ? (
              <Picture
                picture="chosen"
                size={sizes.captureSheet.menu.tick}
                colour={colours.strong}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function FadeIn({ children }: { children: ReactNode }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const fading = moveAt(opacity, 1, paces.touch, useNativeDriver);
    fading.start();
    return () => fading.stop();
  }, [opacity]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

const kindInset = sizes.captureSheet.kind.width - sizes.captureSheet.kind.overhang + spacing.small;

const styles = StyleSheet.create({
  capture: {
    gap: spacing.small,
    paddingTop: spacing.medium,
    paddingRight: spacing.medium,
    paddingBottom: spacing.medium,
    paddingLeft: spacing.large,
  },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  kind: {
    width: sizes.captureSheet.kind.width,
    height: sizes.captureSheet.kind.height,
    marginLeft: -sizes.captureSheet.kind.overhang,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.menu,
  },
  kindOpen: { backgroundColor: colours.surface },
  chevron: { position: "absolute", right: 0, bottom: spacing.extraSmall },
  title: { flex: 1, minWidth: 0 },
  details: { marginTop: -spacing.medium, marginLeft: kindInset },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  whenInline: {
    marginTop: spacing.extraSmall,
    paddingTop: spacing.small,
    borderTopColor: colours.surface,
    borderTopWidth: lines.hairline,
  },
  whenBelow: {
    paddingTop: spacing.medium,
    paddingHorizontal: spacing.large,
    paddingBottom: spacing.medium,
  },
  added: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.extraSmall,
    marginTop: spacing.extraSmall,
    paddingTop: spacing.extraSmall,
    borderTopColor: colours.surface,
    borderTopWidth: lines.hairline,
  },
  said: { flex: 1, minWidth: 0 },
  menu: {
    width: sizes.captureSheet.menu.width,
    marginLeft: spacing.extraSmall,
    marginBottom: spacing.small,
    paddingVertical: spacing.extraSmall,
    backgroundColor: colours.sticker,
    borderRadius: radii.menu,
    boxShadow: boxShadow(depth.lifted),
    transform: [{ rotate: `${sizes.captureSheet.menu.turn}deg` }],
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    height: sizes.touchTarget,
    paddingHorizontal: spacing.medium,
  },
  menuPressed: { backgroundColor: colours.shade },
  menuTitle: { flex: 1 },
});
