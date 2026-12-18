import { limitItemTitle, timeOfDay } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { TimeField } from "../capture/time-field";
import { eventEndingAt, eventStartingAt } from "../capture/when-picking";
import { Button, RoundButton } from "../design/buttons";
import { Field } from "../design/field";
import { band, text, textState } from "../design/styles";
import { spacing } from "../design/tokens";
import { describeDay, describeTime } from "../page/calendar-date";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { Checkbox } from "../tasks/checkbox";
import { doneTasks } from "../tasks/task-lists";
import { type EventTimeDraft, timeFromDraft } from "./events";
import { keepLastSpace, readLastSpace } from "./last-space";

type Adding = "task" | "event";

/** What tapping an empty spot in a day offers: a new task or event on that day, in a space picked
 *  as last time on this device, or one of the member's open tasks without a date. Each takes the
 *  time tapped, or none in a day's head or a month's square, where an event is all day. */
export function AddToDay({
  date,
  time: tapped,
  state,
  sync,
  onClose,
}: {
  date: string;
  /** The time tapped, in minutes after midnight, or null for none. */
  time: number | null;
  state: SyncState;
  sync: HouseholdSync;
  onClose: () => void;
}) {
  const { height } = useWindowDimensions();
  const [adding, setAdding] = useState<Adding>("task");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [allDay, setAllDay] = useState(tapped === null);
  const [draft, setDraft] = useState<EventTimeDraft>(() => {
    const day = { allDay: false, startsOn: date, endsOn: date };
    return tapped === null
      ? { ...day, startTime: "09:00", endTime: "10:00" }
      : eventStartingAt({ ...day, startTime: "", endTime: "" }, timeOfDay(tapped));
  });
  const where = `${describeDay(date)}${tapped === null ? "" : ` at ${describeTime(tapped)}`}`;
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    readLastSpace("calendar").then((spaceId) => {
      if (current) setLast(spaceId);
    });
    return () => {
      current = false;
    };
  }, []);

  const spaces = adding === "event" ? state.spaces.filter(hasCalendar) : state.spaces;
  const spaceId =
    [picked, last].find((id) => spaces.some((space) => space.id === id)) ?? spaces[0]?.id ?? null;
  const time = allDay
    ? ({ allDay: true, startsOn: date, endsOn: date } as const)
    : timeFromDraft(draft);
  const titleProblem = sync.titleProblem(title);
  const otherProblem =
    ("problem" in time ? time.problem : null) ??
    (spaceId === null ? "Events go in spaces with a Google calendar." : null);
  const problem = titleProblem ?? otherProblem;
  const done = doneTasks(state.items, state.completions.values());
  const undated = [...state.items.values()].filter(
    (item) => item.kind === ItemKind.TASK && item.date === "" && !done.has(item.id),
  );

  const add = () => {
    if (problem || spaceId === null || "problem" in time) return;
    void keepLastSpace("calendar", spaceId);
    if (adding === "task") sync.addTask(spaceId, title, { date, time: tapped });
    else {
      void keepLastSpace("event", spaceId);
      sync.addEvent(spaceId, { title, description: "", time });
    }
    onClose();
  };

  return (
    <View
      style={[styles.panel, { maxHeight: height * 0.45 }]}
      accessibilityLabel={`Add to ${where}`}
    >
      <ScrollView contentContainerStyle={styles.form}>
        <Text style={styles.heading}>Add to {where}</Text>
        <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Add a">
          {(["task", "event"] as const).map((kind) => (
            <Checkbox
              key={kind}
              checked={adding === kind}
              label={kind === "task" ? "New task" : "New event"}
              onChange={() => setAdding(kind)}
            >
              <Text style={styles.line}>{kind === "task" ? "Task" : "Event"}</Text>
            </Checkbox>
          ))}
        </View>
        <Field
          label="Title"
          value={title}
          onChangeText={(text) => setTitle(limitItemTitle(text))}
          onSubmitEditing={add}
          problem={title === "" ? null : titleProblem}
        />
        {adding === "event" ? (
          <View style={styles.row}>
            <Checkbox checked={allDay} label="All day" onChange={setAllDay}>
              <Text style={styles.line}>All day</Text>
            </Checkbox>
            {allDay ? null : (
              <>
                <TimeField
                  label="Starts at"
                  time={draft.startTime}
                  onChange={(time) => setDraft(eventStartingAt(draft, time))}
                />
                <Text style={text.smallButton} aria-hidden>
                  –
                </Text>
                <TimeField
                  label="Ends at"
                  time={draft.endTime}
                  onChange={(time) => setDraft(eventEndingAt(draft, time))}
                />
              </>
            )}
          </View>
        ) : null}
        <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Space">
          {spaces.map((space) => (
            <Checkbox
              key={space.id}
              checked={space.id === spaceId}
              label={`In ${nameOf(space)}`}
              onChange={() => setPicked(space.id)}
            >
              <Text style={styles.line}>{nameOf(space)}</Text>
            </Checkbox>
          ))}
        </View>
        {otherProblem && title !== "" ? <Text style={styles.problem}>{otherProblem}</Text> : null}
        <View style={styles.row}>
          <Button
            title={adding === "task" ? "Add task" : "Add event"}
            look="ink"
            disabled={problem !== null}
            onPress={add}
          />
          <RoundButton label="Close" picture="close" onPress={onClose} />
        </View>
        {undated.length > 0 ? (
          <>
            <Text style={styles.line}>Or give an open task without a date this day:</Text>
            <View accessibilityRole="list" accessibilityLabel="Open tasks without a date">
              {undated.map((task) => (
                <Pressable
                  key={task.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Put “${task.title}” on this day`}
                  onPress={() => {
                    sync.setDate(task.id, date, tapped);
                    onClose();
                  }}
                  style={styles.task}
                >
                  <Text style={styles.title}>{task.title}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

function hasCalendar(space: Space): boolean {
  return space.calendarState !== CalendarState.NONE;
}

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  panel: { ...band, paddingHorizontal: spacing.medium, paddingVertical: spacing.small },
  form: { gap: spacing.small },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  heading: text.heading,
  line: text.detail,
  title: text.entry,
  task: { paddingVertical: spacing.extraSmall },
  problem: { ...text.detail, ...textState.alert },
});
