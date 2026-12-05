import { limitItemDescription, limitItemTitle, sameEventTime } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, type Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import {
  Button,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { field, printed, typed } from "../design/styles";
import { colours } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { archivedSpaceOf } from "../sync/household-sync";
import { ArchivedItem } from "../tasks/archived-item";
import { Checkbox } from "../tasks/checkbox";
import { EventNesting, repeats } from "../tasks/task-nesting";
import {
  describeEventTime,
  draftOf,
  type EventTimeDraft,
  newEventDraft,
  timeFromDraft,
  timeOf,
  upcomingEvents,
} from "./events";

/** The upcoming events in spaces that aren't archived, a series once, with ways to add one and to
 *  open one to change, move or delete it: `open` is the event that's open, or "new" for a new one.
 *  Events go only in spaces that have a Google calendar. */
export function EventsPanel({
  open,
  onOpen: setOpen,
}: {
  open: string | "new" | null;
  onOpen: (open: string | "new" | null) => void;
}) {
  const { state } = useHousehold();
  const { height } = useWindowDimensions();
  const withCalendar = spacesWithCalendar(state.spaces);
  const openEvent = open === null || open === "new" ? undefined : state.items.get(open);

  if (open === "new" || openEvent) {
    return (
      <EventEditor
        key={openEvent?.id ?? "new"}
        event={openEvent}
        spaces={withCalendar}
        onOpenTask={setOpen}
        onClose={() => setOpen(null)}
      />
    );
  }
  const listed = new Set(state.spaces.map(({ id }) => id));
  const upcoming = upcomingEvents(
    [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId)),
  );
  const spaceName = (spaceId: string) =>
    state.spaces.find(({ id }) => id === spaceId)?.name ?? "a space";
  return (
    <View style={[styles.panel, { maxHeight: height * 0.3 }]}>
      <View style={styles.row}>
        <Text style={styles.heading}>Upcoming events</Text>
        <Button
          title="New event"
          disabled={withCalendar.length === 0}
          onPress={() => setOpen("new")}
        />
      </View>
      {withCalendar.length === 0 ? (
        <Text style={styles.line}>Events go in spaces with a Google calendar.</Text>
      ) : null}
      <ScrollView accessibilityRole="list" accessibilityLabel="Upcoming events">
        {upcoming.length === 0 ? <Text style={styles.line}>Nothing coming up.</Text> : null}
        {upcoming.map((event) => {
          const time = timeOf(event);
          const from = event.createdBy === "" ? ", added in Google Calendar" : "";
          const repeating = repeats(event) ? ", repeats" : "";
          return (
            <Pressable
              key={event.id}
              accessibilityRole="button"
              accessibilityLabel={`Event: ${event.title}`}
              onPress={() => setOpen(event.id)}
              style={styles.event}
            >
              <Text style={styles.title}>{event.title}</Text>
              <Text style={styles.line}>
                {time ? describeEventTime(time) : ""} · {spaceName(event.spaceId)}
                {from}
                {repeating}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The spaces events can go in: those with a Google calendar. */
export function spacesWithCalendar(spaces: readonly Space[]): Space[] {
  return spaces.filter(({ calendarState }) => calendarState !== CalendarState.NONE);
}

type EventEdits = { title?: string; description?: string; time?: EventTimeDraft };

/** A new event's fields, or an event's, to save, with ways to put the event under a task, move it
 *  to another of `spaces` and delete it. An occurrence of a repeating series changes on its own,
 *  and moves only with its series, in Google Calendar. */
export function EventEditor({
  event,
  spaces,
  onOpenTask,
  onClose,
}: {
  event: Item | undefined;
  /** The spaces it can go in, which have a Google calendar. */
  spaces: Space[];
  onOpenTask: (itemId: string) => void;
  onClose: () => void;
}) {
  const { state, sync } = useHousehold();
  const { height } = useWindowDimensions();
  const [edits, setEdits] = useState<EventEdits>({});
  const [spaceId, setSpaceId] = useState(spaces[0]?.id ?? "");
  const archived = event && archivedSpaceOf(state, event);
  if (event && archived) return <ArchivedItem item={event} space={archived} onClose={onClose} />;
  const time = event ? timeOf(event) : null;
  const title = edits.title ?? event?.title ?? "";
  const description = edits.description ?? event?.description ?? "";
  const draft = edits.time ?? (time ? draftOf(time) : newEventDraft());
  const chosen = timeFromDraft(draft);
  const problem = sync.titleProblem(title) ?? ("problem" in chosen ? chosen.problem : null);
  const edit = (more: EventEdits) => setEdits((before) => ({ ...before, ...more }));
  const editTime = (more: Partial<EventTimeDraft>) => edit({ time: { ...draft, ...more } });

  const save = () => {
    if (problem || "problem" in chosen) return;
    if (!event) {
      sync.addEvent(spaceId, { title, description, time: chosen });
      onClose();
      return;
    }
    if (edits.title !== undefined && title.trim() !== event.title) {
      sync.setTitle(event.id, title);
    }
    if (edits.description !== undefined && description !== event.description) {
      sync.setDescription(event.id, description);
    }
    if (edits.time !== undefined && (!time || !sameEventTime(time, chosen))) {
      sync.setEventTime(event.id, chosen);
    }
    setEdits({});
  };
  const others = spaces.filter(({ id }) => id !== event?.spaceId);
  const spaceOf = event && state.spaces.find(({ id }) => id === event.spaceId);

  return (
    <View
      style={[styles.panel, { maxHeight: height * 0.45 }]}
      accessibilityLabel={event ? `Event: ${event.title}` : "New event"}
    >
      <ScrollView contentContainerStyle={styles.form}>
        {event?.createdBy === "" ? <Text style={styles.line}>Added in Google Calendar</Text> : null}
        {event && repeats(event) ? (
          <Text style={styles.line}>
            Repeats. Changes here are to this day only: the whole series is changed in Google
            Calendar.
          </Text>
        ) : null}
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={(text) => edit({ title: limitItemTitle(text) })}
          placeholder="Title"
          accessibilityLabel="Title"
        />
        <TextInput
          style={[styles.input, styles.description]}
          value={description}
          onChangeText={(text) => edit({ description: limitItemDescription(text) })}
          placeholder="Description"
          accessibilityLabel="Description"
          multiline
        />
        <EventTimeFields draft={draft} onChange={editTime} />
        {event ? (
          <Text style={styles.line}>In {spaceOf?.name ?? "a space"}</Text>
        ) : (
          <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Space">
            {spaces.map((space) => (
              <Checkbox
                key={space.id}
                checked={space.id === spaceId}
                label={`In ${space.name}`}
                onChange={() => setSpaceId(space.id)}
              >
                <Text style={styles.line}>{space.name}</Text>
              </Checkbox>
            ))}
          </View>
        )}
        {problem ? <Text style={styles.problem}>{problem}</Text> : null}
        <View style={styles.row}>
          <Button
            title={event ? "Save" : "Add event"}
            disabled={problem !== null || (event !== undefined && Object.keys(edits).length === 0)}
            onPress={save}
          />
          <Button title="Close" onPress={onClose} />
        </View>
        {event ? (
          <EventNesting event={event} state={state} sync={sync} onOpenTask={onOpenTask} />
        ) : null}
        {event && repeats(event) ? (
          <Text style={styles.line}>
            A repeating event moves with its series, in Google Calendar.
          </Text>
        ) : null}
        {event && !repeats(event) && others.length > 0 ? (
          <>
            <Text style={styles.line}>Move to</Text>
            <View style={styles.row}>
              {others.map((space) => (
                <Button
                  key={space.id}
                  title={space.name}
                  accessibilityLabel={`Move to ${space.name}`}
                  onPress={() => sync.moveEvent(event.id, space.id)}
                />
              ))}
            </View>
          </>
        ) : null}
        {event ? (
          <Button
            title="Delete event"
            onPress={() => {
              sync.deleteEvent(event.id);
              onClose();
            }}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

/** The fields of an event's time: whether it's all day, its first and last days, and unless it's
 *  all day, when it starts and ends. */
export function EventTimeFields({
  draft,
  onChange,
}: {
  draft: EventTimeDraft;
  onChange: (changed: Partial<EventTimeDraft>) => void;
}) {
  return (
    <>
      <Checkbox checked={draft.allDay} label="All day" onChange={(allDay) => onChange({ allDay })}>
        <Text style={styles.line}>All day</Text>
      </Checkbox>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={draft.startsOn}
          onChangeText={(startsOn) => onChange({ startsOn })}
          placeholder="First day, as in 2026-11-17"
          accessibilityLabel="First day"
        />
        {draft.allDay ? null : (
          <TextInput
            style={styles.input}
            value={draft.startTime}
            onChangeText={(startTime) => onChange({ startTime })}
            placeholder="Starts at, as in 19:00"
            accessibilityLabel="Starts at"
          />
        )}
      </View>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={draft.endsOn}
          onChangeText={(endsOn) => onChange({ endsOn })}
          placeholder="Last day, as in 2026-11-17"
          accessibilityLabel="Last day"
        />
        {draft.allDay ? null : (
          <TextInput
            style={styles.input}
            value={draft.endTime}
            onChangeText={(endTime) => onChange({ endTime })}
            placeholder="Ends at, as in 20:00"
            accessibilityLabel="Ends at"
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colours.sticker,
    borderBottomColor: colours.rule,
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
  },
  form: { gap: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  heading: { ...printed.semiBold, fontSize: 14, color: colours.strong, flexGrow: 1 },
  event: { paddingVertical: 4 },
  title: { ...typed.regular, fontSize: 15, color: colours.dark },
  line: { ...printed.regular, fontSize: 12, color: colours.label },
  input: {
    ...field,
    borderColor: colours.rule,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  description: { minHeight: 60, textAlignVertical: "top" },
  problem: { ...printed.regular, fontSize: 12, color: colours.refused },
});
