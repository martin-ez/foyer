import { limitItemTitle } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ComponentRef, useRef, useState } from "react";
import { StyleSheet, Text, type TextInput, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/event-editor";
import { nextHourDraft } from "../calendar/events";
import { Button, DroppablePill, PillChoice, RoundButton } from "../design/buttons";
import { Field } from "../design/field";
import { NotePicture, Picture } from "../design/pictures";
import { text } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import type { CaptureStart } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { useOpenItem, useOpenNotebook } from "../shell/layers";
import { Sheet, SheetBody } from "../shell/sheets";
import { useToday } from "../shell/today";
import { SpaceTab } from "../spaces/space-tab";
import { addedTo, type CaptureKind, captureDay, startOfCapture } from "./capture-start";

const kinds: { kind: CaptureKind; title: string }[] = [
  { kind: "task", title: "Task" },
  { kind: "note", title: "Note" },
  { kind: "event", title: "Event" },
];

/** The capture, on a sheet, opening as a task: a line that adds a task, says where it went and
 *  clears, starting from `start`'s space and day, each in a pill that drops it. As a note, Return
 *  opens it in its notebook, titled by the line or untitled when it's empty; as an event, the line
 *  carries into an event that day, or today. */
export function CaptureSheet({ start, onClose }: { start: CaptureStart; onClose: () => void }) {
  const { state, sync } = useHousehold();
  const openNotebook = useOpenNotebook();
  const openItem = useOpenItem();
  const [kind, setKind] = useState<CaptureKind>("task");
  const [title, setTitle] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const [dropped, setDropped] = useState({ from: start, space: false, date: false });
  const [newEvent, setNewEvent] = useState<{ key: number; at: Date } | null>(null);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const today = useToday();
  const inbox = state.spaces.find(({ kind }) => kind === SpaceKind.INBOX);
  const startsFrom = dropped.from === start ? dropped : { space: false, date: false };
  const { space, date } = startOfCapture(start, state.spaces, startsFrom, kind);
  const into = space ?? inbox;
  const titled = kind === "note" ? ItemKind.NOTE : ItemKind.TASK;
  const blocked = !into || sync.titleProblem(title, titled) !== null;
  const add = () => {
    if (!into || blocked) return;
    if (kind === "note") {
      const noteId = sync.addNote(into.id, title);
      onClose();
      openNotebook(into.id, noteId);
      return;
    }
    sync.addTask(into.id, title, date ? { date } : undefined);
    setTitle("");
    setAdded(addedTo(title, { space, date }, today));
  };
  const drop = (part: "space" | "date") => {
    setDropped({ ...startsFrom, from: start, [part]: true });
    setAdded(null);
    field.current?.focus();
  };
  const choose = (chosen: CaptureKind) => {
    if (chosen === kind) return;
    setKind(chosen);
    setAdded(null);
    if (chosen === "event") setNewEvent({ key: 0, at: new Date() });
    else field.current?.focus();
  };
  const said = !into ? "Waiting for the household's spaces…" : (added ?? "");
  const opens =
    kind === "note" ? "Return opens it to write on" : "Return adds it and clears the line";

  return (
    <Sheet label="Capture" width="capture" onClose={onClose}>
      <SheetBody alone>
        <View style={styles.kinds}>
          <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Kind">
            {kinds.map((choice) => (
              <PillChoice
                key={choice.kind}
                title={choice.title}
                chosen={choice.kind === kind}
                before={(ink) => <KindPicture kind={choice.kind} ink={ink} />}
                onPress={() => choose(choice.kind)}
              />
            ))}
          </View>
          <RoundButton label="Close" picture="close" onPress={onClose} />
        </View>
        {kind === "event" && newEvent ? (
          <EventEditor
            key={newEvent.key}
            event={undefined}
            spaces={spacesWithCalendar(state.spaces)}
            start={{
              title,
              time: nextHourDraft(newEvent.at, date ?? undefined),
              spaceId: space?.id,
            }}
            onSheet
            onTitle={(changed) => {
              setTitle(changed);
              setAdded(null);
            }}
            onAdded={(event) => {
              const went = state.spaces.find(({ id }) => id === event.spaceId) ?? null;
              setAdded(addedTo(event.title, { space: went, date: null }, today));
            }}
            onOpenTask={openItem}
            onClose={() => {
              setTitle("");
              setNewEvent({ key: newEvent.key + 1, at: new Date() });
            }}
          />
        ) : (
          <>
            <View style={styles.line}>
              <Field
                ref={field}
                label="Title"
                labelHidden
                style={styles.title}
                value={title}
                onChangeText={(text) => {
                  setTitle(limitItemTitle(text));
                  setAdded(null);
                }}
                onSubmitEditing={add}
                submitBehavior="submit"
                blurOnSubmit={false}
                autoFocus
                placeholder={kind === "note" ? "Capture a note" : "Capture a task"}
              />
              <Button title="Add" look="ink" disabled={blocked} onPress={add} />
            </View>
            {!space && !date ? (
              said === "" ? (
                <Text style={text.detail}>Goes to your Inbox · {opens}</Text>
              ) : null
            ) : (
              <>
                <View style={styles.where}>
                  <Text style={text.detail}>{space ? "Goes to" : "Goes to your Inbox, dated"}</Text>
                  {space ? (
                    <DroppablePill
                      title={space.name}
                      label={`Don't put it in ${space.name}`}
                      before={<SpaceTab colour={space.colour} />}
                      onDrop={() => drop("space")}
                    />
                  ) : null}
                  {space && date ? <Text style={text.detail}>dated</Text> : null}
                  {date ? (
                    <DroppablePill
                      title={captureDay(date, today)}
                      label={`Don't date it ${captureDay(date, today)}`}
                      onDrop={() => drop("date")}
                    />
                  ) : null}
                </View>
                {said === "" ? <Text style={text.detail}>{opens}</Text> : null}
              </>
            )}
          </>
        )}
        <Text style={text.detail} role="status" accessibilityLiveRegion="polite">
          {said}
        </Text>
      </SheetBody>
    </Sheet>
  );
}

function KindPicture({ kind, ink }: { kind: CaptureKind; ink: string }) {
  if (kind === "note") return <NotePicture size={sizes.mark.small} />;
  return (
    <Picture picture={kind === "task" ? "task" : "ticket"} size={sizes.mark.small} colour={ink} />
  );
}

const styles = StyleSheet.create({
  kinds: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  choices: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.medium },
  title: { flex: 1, minWidth: 0 },
  where: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
});
