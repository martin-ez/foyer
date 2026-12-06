import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type EventTimeDraft, timeFromDraft } from "../calendar/events";
import { EventTimeFields, spacesWithCalendar } from "../calendar/events-panel";
import { Button } from "../design/buttons";
import { text, textState } from "../design/styles";
import { spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { localToday } from "../page/calendar-date";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { Checkbox } from "./checkbox";
import {
  changesIntoEvent,
  changesIntoNote,
  eventDraftOfTask,
  type ItemsUnderTurned,
  itemsDirectlyUnder,
} from "./turning";

/** Ways to turn a task into a note or an event, each saying what will change before it's done. A
 *  task turned into a note opens in the Notebook. */
export function TurnTask({
  task,
  state,
  sync,
}: {
  task: Item;
  state: SyncState;
  sync: HouseholdSync;
}) {
  const [turning, setTurning] = useState<"note" | "event" | null>(null);
  if (turning === "note") {
    return (
      <TurnIntoNote
        task={task}
        state={state}
        onTurn={() => {
          sync.turnIntoNote(task.id);
          openNote(task, state.spaces);
        }}
        onKeep={() => setTurning(null)}
      />
    );
  }
  if (turning === "event") {
    return <TurnIntoEvent task={task} state={state} sync={sync} onKeep={() => setTurning(null)} />;
  }
  return (
    <View style={styles.row}>
      <Button title="Turn into a note" onPress={() => setTurning("note")} />
      <Button title="Turn into an event" onPress={() => setTurning("event")} />
    </View>
  );
}

function TurnIntoNote({
  task,
  state,
  onTurn,
  onKeep,
}: {
  task: Item;
  state: SyncState;
  onTurn: () => void;
  onKeep: () => void;
}) {
  return (
    <View style={styles.section} role="group" aria-label="Turn into a note">
      <Text style={styles.heading}>Turn this task into a note?</Text>
      <Changes changes={changesIntoNote(task, state)} />
      <View style={styles.row}>
        <Button title="Turn it into a note" look="ink" onPress={onTurn} />
        <Button title="Keep it as a task" onPress={onKeep} />
      </View>
    </View>
  );
}

function TurnIntoEvent({
  task,
  state,
  sync,
  onKeep,
}: {
  task: Item;
  state: SyncState;
  sync: HouseholdSync;
  onKeep: () => void;
}) {
  const withCalendar = spacesWithCalendar(state.spaces);
  const staysInSpace = withCalendar.some(({ id }) => id === task.spaceId);
  const [draft, setDraft] = useState<EventTimeDraft>(() => eventDraftOfTask(task, localToday()));
  const [chosenSpace, setChosenSpace] = useState<string | null>(null);
  const [under, setUnder] = useState<ItemsUnderTurned>("move-up");
  const chosen = withCalendar.find(({ id }) => id === chosenSpace) ?? withCalendar[0];
  const spaceId = staysInSpace ? task.spaceId : (chosen?.id ?? "");
  const time = timeFromDraft(draft);
  const parent = task.parentId ? state.items.get(task.parentId) : undefined;
  const holds = itemsDirectlyUnder(task, state).length > 0;
  const problem =
    withCalendar.length === 0
      ? "Events go in spaces with a Google calendar, and none has one yet."
      : "problem" in time
        ? time.problem
        : null;
  const turn = () => {
    if (problem || "problem" in time) return;
    sync.turnIntoEvent(task.id, { time, spaceId, under: parent ? under : "to-top" });
  };
  const spaceName = (id: string) => {
    const space = state.spaces.find((each) => each.id === id);
    return space?.kind === SpaceKind.INBOX ? "the Inbox" : (space?.name ?? "its space");
  };

  return (
    <View style={styles.section} role="group" aria-label="Turn into an event">
      <Text style={styles.heading}>Turn this task into an event?</Text>
      <EventTimeFields draft={draft} onChange={(changed) => setDraft({ ...draft, ...changed })} />
      {staysInSpace || withCalendar.length === 0 ? null : (
        <>
          <Text style={styles.line}>
            Events go in spaces with a Google calendar, and {spaceName(task.spaceId)} has none.
            Which space should it go in?
          </Text>
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Space">
            {withCalendar.map((space) => (
              <Checkbox
                key={space.id}
                checked={space.id === chosen?.id}
                label={`In ${space.name}`}
                onChange={() => setChosenSpace(space.id)}
              >
                <Text style={styles.line}>{space.name}</Text>
              </Checkbox>
            ))}
          </View>
        </>
      )}
      {holds && parent ? (
        <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Items under it">
          <Checkbox
            checked={under === "move-up"}
            label={`Move them up to “${parent.title}”`}
            onChange={() => setUnder("move-up")}
          >
            <Text style={styles.line}>Move them up to “{parent.title}”</Text>
          </Checkbox>
          <Checkbox
            checked={under === "to-top"}
            label={`Move them to the top of ${spaceName(task.spaceId)}`}
            onChange={() => setUnder("to-top")}
          >
            <Text style={styles.line}>Move them to the top of {spaceName(task.spaceId)}</Text>
          </Checkbox>
        </View>
      ) : null}
      {problem ? (
        <Text style={styles.problem}>{problem}</Text>
      ) : (
        <Changes
          changes={changesIntoEvent(task, { spaceId, under: parent ? under : "to-top" }, state)}
        />
      )}
      <View style={styles.row}>
        <Button
          title="Turn it into an event"
          look="ink"
          disabled={problem !== null}
          onPress={turn}
        />
        <Button title="Keep it as a task" onPress={onKeep} />
      </View>
    </View>
  );
}

function Changes({ changes }: { changes: string[] }) {
  return (
    <View accessibilityRole="list" accessibilityLabel="What changes">
      {changes.map((change) => (
        <Text key={change} style={styles.line}>
          {change}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.small },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  heading: text.heading,
  line: text.detail,
  problem: { ...text.detail, ...textState.alert },
});
