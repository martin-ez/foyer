import { limitItemDescription, limitItemTitle } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type TextInput,
  type TextInputKeyPressEvent,
  View,
} from "react-native";
import { EventTimeFields, useLastEventSpace } from "../calendar/event-editor";
import { type EventTimeDraft, nextHourDraft, timeFromDraft } from "../calendar/events";
import { keepLastSpace } from "../calendar/last-space";
import { Button, Chip, PictureButton, SendButton } from "../design/buttons";
import { Field } from "../design/field";
import { moveAt } from "../design/motion";
import { Picture, type PictureName } from "../design/pictures";
import { text, textState, unseen } from "../design/styles";
import { boxShadow, colours, depth, lines, paces, radii, sizes, spacing } from "../design/tokens";
import type { CaptureStart } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { useOpenItem, useOpenNotebook } from "../shell/layers";
import { Sheet } from "../shell/sheets";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import {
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

const kinds: Record<CaptureKind, { title: string; picture: PictureName; writes: string }> = {
  task: { title: "Task", picture: "task", writes: "Capture a task" },
  note: { title: "Note", picture: "note", writes: "Capture a note" },
  event: { title: "Event", picture: "ticket", writes: "Capture an event" },
};
const kindsInOrder: CaptureKind[] = ["task", "note", "event"];

const useNativeDriver = Platform.OS !== "web";

type Opened = "kinds" | "spaces" | "when";

type Picked = { from: CaptureStart; spaceId?: string; when?: TaskWhen; event?: EventTimeDraft };

type Added = { itemId: string; kind: CaptureKind; said: string };

/** The capture, on a sheet: a kind, a line that is only ever the title, and a send button, as
 *  Return. Once something's written, or from the start for what the view gives, chips say where it
 *  goes and when and open a line for details; once added, a line says where it went. */
export function CaptureSheet({ start, onClose }: { start: CaptureStart; onClose: () => void }) {
  const { state, sync } = useHousehold();
  const openNotebook = useOpenNotebook();
  const openItem = useOpenItem();
  const today = useToday();
  const [kind, setKind] = useState<CaptureKind>("task");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [details, setDetails] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [picked, setPicked] = useState<Picked>({ from: start });
  const [added, setAdded] = useState<Added | null>(null);
  const [openedAt] = useState(() => new Date());
  const lastEvent = useLastEventSpace(kind === "event");
  const line = useRef<ComponentRef<typeof TextInput>>(null);
  const detailsLine = useRef<ComponentRef<typeof TextInput>>(null);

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
    !space ||
    timeProblem !== null ||
    spaceProblem !== null ||
    sync.titleProblem(title, kind === "note" ? ItemKind.NOTE : ItemKind.TASK) !== null;
  const written = title !== "";
  const whenSaid =
    kind === "task"
      ? taskWhenChip(when, today)
      : kind === "event"
        ? eventWhenChip(event, today)
        : null;
  const shows = {
    space:
      space !== null &&
      (written || kind === "event" || space.kind !== SpaceKind.INBOX || now.spaceId !== undefined),
    when: kind !== "note" && (written || whenSaid !== null || now.when !== undefined),
    details: kind !== "note" && (written || details || description !== ""),
  };
  const choice = kinds[kind];

  const focusLine = () => line.current?.focus();
  const pick = (more: Omit<Picked, "from">) => setPicked({ ...now, ...more, from: start });
  const toggle = (which: Opened) => setOpened(opened === which ? null : which);
  const add = () => {
    if (!space || blocked) return;
    if (kind === "note") {
      const noteId = sync.addNote(space.id, title);
      onClose();
      openNotebook(space.id, noteId);
      return;
    }
    let itemId: string;
    if (kind === "event") {
      if ("problem" in eventTime) return;
      void keepLastSpace("event", space.id);
      itemId = sync.addEvent(space.id, { title, description, time: eventTime });
    } else {
      itemId = sync.addTask(space.id, title, { ...datedFor(when), description });
    }
    setAdded({ itemId, kind, said: addedTo(title, space) });
    setTitle("");
    setDescription("");
    setDetails(false);
    setOpened(null);
    focusLine();
  };
  const undo = () => {
    if (!added) return;
    if (state.items.has(added.itemId)) {
      if (added.kind === "event") sync.deleteEvent(added.itemId);
      else sync.deleteTask(added.itemId);
    }
    setAdded(null);
    focusLine();
  };
  const openAdded = () => {
    if (!added) return;
    onClose();
    openItem(added.itemId);
  };
  const closeOnEscape = ({ nativeEvent }: TextInputKeyPressEvent) => {
    if (nativeEvent.key !== "Escape") return;
    if (opened) setOpened(null);
    else onClose();
  };

  return (
    <Sheet
      label="Capture"
      width="capture"
      besideCloses
      onClose={onClose}
      above={
        opened === "kinds" ? (
          <KindsMenu
            kind={kind}
            onChoose={(chosen) => {
              setKind(chosen);
              setOpened(null);
              focusLine();
            }}
          />
        ) : null
      }
    >
      <View style={styles.capture}>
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
            ref={line}
            label="Title"
            labelHidden
            plain
            look="capture"
            style={styles.title}
            value={title}
            onChangeText={(typed) => {
              setTitle(limitItemTitle(typed));
              setAdded(null);
            }}
            onKeyPress={closeOnEscape}
            onSubmitEditing={add}
            submitBehavior="submit"
            blurOnSubmit={false}
            autoFocus
            placeholder={choice.writes}
          />
          <SendButton label="Add" disabled={blocked || title.trim() === ""} onPress={add} />
        </View>
        {details && kind !== "note" ? (
          <Field
            ref={detailsLine}
            label="Details"
            labelHidden
            plain
            look="note"
            style={styles.details}
            value={description}
            onChangeText={(typed) => setDescription(limitItemDescription(typed))}
            onKeyPress={closeOnEscape}
            onSubmitEditing={add}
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
                <Chip
                  title={spaceName(space)}
                  label={`Where it goes: ${spaceName(space)}`}
                  before={<SpaceTab colour={space.colour} />}
                  onPress={() => toggle("spaces")}
                />
              </FadeIn>
            ) : null}
            {shows.when ? (
              <FadeIn>
                <Chip
                  title={whenSaid ?? "Date"}
                  label={`When: ${whenSaid ?? "no date"}`}
                  picture="calendar"
                  faint={whenSaid === null}
                  expanded={opened === "when"}
                  onPress={() => toggle("when")}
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
        {opened === "when" && kind === "task" ? (
          <TaskWhenFields
            when={when}
            onChange={(changed) => pick({ when: changed })}
            onDone={() => {
              setOpened(null);
              focusLine();
            }}
          />
        ) : null}
        {opened === "when" && kind === "event" ? (
          <View style={styles.when}>
            <EventTimeFields
              draft={event}
              onChange={(changed) => pick({ event: { ...event, ...changed } })}
            />
            <WhenDone
              onDone={() => {
                setOpened(null);
                focusLine();
              }}
            />
          </View>
        ) : null}
        {(spaceProblem ?? timeProblem) ? (
          <Text style={[text.detail, kind === "event" || timeProblem ? textState.alert : null]}>
            {spaceProblem ?? timeProblem}
          </Text>
        ) : null}
        <View style={added ? styles.added : null}>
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
              <Button title="Open" look="bare" small onPress={openAdded} />
              <Button title="Undo" look="bare" small onPress={undo} />
            </>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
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

function TaskWhenFields({
  when,
  onChange,
  onDone,
}: {
  when: TaskWhen;
  onChange: (when: TaskWhen) => void;
  onDone: () => void;
}) {
  return (
    <View style={styles.when}>
      <View style={styles.whenRow}>
        <Field
          label="Date"
          style={styles.half}
          value={when.date}
          onChangeText={(date) => onChange({ ...when, date })}
          placeholder="As in 2026-11-17"
        />
        <Field
          label="Time"
          style={styles.half}
          value={when.time}
          onChangeText={(time) => onChange({ ...when, time })}
          placeholder="As in 19:00"
        />
      </View>
      <WhenDone onClear={() => onChange({ date: "", time: "" })} onDone={onDone} />
    </View>
  );
}

function WhenDone({ onClear, onDone }: { onClear?: () => void; onDone: () => void }) {
  return (
    <View style={styles.whenRow}>
      {onClear ? <Button title="Clear" small onPress={onClear} /> : null}
      <Button title="Done" look="ink" small onPress={onDone} />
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
  when: { gap: spacing.small },
  whenRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: spacing.small },
  half: { flex: 1, minWidth: 140 },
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
