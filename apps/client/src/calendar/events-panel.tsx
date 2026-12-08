import { limitItemDescription, limitItemTitle, sameEventTime } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, type Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Button, RoundButton } from "../design/buttons";
import { Field } from "../design/field";
import { band, text, textState } from "../design/styles";
import { spacing } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { SpaceName } from "../spaces/space-tab";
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
import { keepLastSpace, readLastSpace } from "./last-space";

/** The upcoming events in spaces that aren't archived, a series once, each opened with `onOpen`,
 *  and New event, which shows the fields of a new one while `adding`. Events go only in spaces that
 *  have a Google calendar. */
export function EventsPanel({
  adding,
  onAdding,
  onOpen,
}: {
  adding: boolean;
  onAdding: (adding: boolean) => void;
  onOpen: (itemId: string) => void;
}) {
  const { state } = useHousehold();
  const { height } = useWindowDimensions();
  const withCalendar = spacesWithCalendar(state.spaces);

  if (adding) {
    return (
      <EventEditor
        event={undefined}
        spaces={withCalendar}
        onOpenTask={onOpen}
        onClose={() => onAdding(false)}
      />
    );
  }
  const listed = new Set(state.spaces.map(({ id }) => id));
  const upcoming = upcomingEvents(
    [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId)),
  );
  const spaceOf = (spaceId: string) => state.spaces.find(({ id }) => id === spaceId);
  return (
    <View style={[styles.panel, { maxHeight: height * 0.3 }]}>
      <View style={styles.row}>
        <Text style={styles.heading}>Upcoming events</Text>
        <Button
          title="New event"
          disabled={withCalendar.length === 0}
          onPress={() => onAdding(true)}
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
          const space = spaceOf(event.spaceId);
          if (!space) return null;
          return (
            <Pressable
              key={event.id}
              accessibilityRole="button"
              accessibilityLabel={`Event: ${event.title}`}
              onPress={() => onOpen(event.id)}
              style={styles.event}
            >
              <Text style={styles.title}>{event.title}</Text>
              <SpaceName space={space}>
                {time ? ` · ${describeEventTime(time)}` : ""}
                {from}
                {repeating}
              </SpaceName>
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

/** Where a new event starts, as far as it's given: its title, its time, and its space, which it
 *  starts in only when the space has a Google calendar. */
export type NewEventStart = { title?: string; time?: EventTimeDraft; spaceId?: string };

/** A new event's fields, from `start`, else in the space last picked for events on this device,
 *  to add it to one of `spaces`; or an event's, to save, put under a task or delete; then
 *  `onClose`. An occurrence changes on its own. `onSheet`, it lies on a sheet, not in a panel. */
export function EventEditor({
  event,
  spaces,
  start,
  onSheet = false,
  onTitle,
  onAdded,
  onOpenTask,
  onClose,
}: {
  event: Item | undefined;
  /** The spaces it can go in, which have a Google calendar. */
  spaces: Space[];
  start?: NewEventStart;
  onSheet?: boolean;
  /** Hears each change to a new event's title. */
  onTitle?: (title: string) => void;
  /** Hears that a new event was added, before `onClose`, with its title and space. */
  onAdded?: (added: { title: string; spaceId: string }) => void;
  onOpenTask: (itemId: string) => void;
  onClose: () => void;
}) {
  const { state, sync } = useHousehold();
  const { height } = useWindowDimensions();
  const [edits, setEdits] = useState<EventEdits>({});
  const [picked, setPicked] = useState<string | null>(null);
  const last = useLastEventSpace(event === undefined);
  const archived = event && archivedSpaceOf(state, event);
  if (event && archived) return <ArchivedItem item={event} space={archived} />;
  const spaceId =
    [picked, start?.spaceId, last].find((id) => spaces.some((space) => space.id === id)) ??
    spaces[0]?.id ??
    "";
  const time = event ? timeOf(event) : null;
  const title = edits.title ?? event?.title ?? start?.title ?? "";
  const description = edits.description ?? event?.description ?? "";
  const draft = edits.time ?? (time ? draftOf(time) : (start?.time ?? newEventDraft()));
  const chosen = timeFromDraft(draft);
  const titleProblem = sync.titleProblem(title);
  const timeProblem = "problem" in chosen ? chosen.problem : null;
  const spaceProblem =
    !event && spaceId === "" ? "Events go in spaces with a Google calendar." : null;
  const problem = titleProblem ?? timeProblem ?? spaceProblem;
  const edit = (more: EventEdits) => {
    setEdits((before) => ({ ...before, ...more }));
    if (!event && more.title !== undefined) onTitle?.(more.title);
  };
  const editTime = (more: Partial<EventTimeDraft>) => edit({ time: { ...draft, ...more } });

  const save = () => {
    if (problem || "problem" in chosen) return;
    if (!event) {
      void keepLastSpace("event", spaceId);
      sync.addEvent(spaceId, { title, description, time: chosen });
      onAdded?.({ title: title.trim(), spaceId });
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
  const spaceOf = event && state.spaces.find(({ id }) => id === event.spaceId);

  const fields = (
    <>
      {event?.createdBy === "" ? <Text style={styles.line}>Added in Google Calendar</Text> : null}
      {event && repeats(event) ? (
        <Text style={styles.line}>
          Repeats. Changes here are to this day only: the whole series is changed in Google
          Calendar.
        </Text>
      ) : null}
      <Field
        label="Title"
        value={title}
        onChangeText={(text) => edit({ title: limitItemTitle(text) })}
        problem={event || title !== "" ? titleProblem : null}
      />
      <Field
        label="Description"
        value={description}
        onChangeText={(text) => edit({ description: limitItemDescription(text) })}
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
              onChange={() => setPicked(space.id)}
            >
              <Text style={styles.line}>{space.name}</Text>
            </Checkbox>
          ))}
        </View>
      )}
      {timeProblem || spaceProblem ? (
        <Text style={styles.problem}>{timeProblem ?? spaceProblem}</Text>
      ) : null}
      <View style={styles.row}>
        <Button
          title={event ? "Save" : "Add event"}
          look="ink"
          disabled={problem !== null || (event !== undefined && Object.keys(edits).length === 0)}
          onPress={save}
        />
        {onSheet ? null : <RoundButton label="Close" picture="close" onPress={onClose} />}
      </View>
      {event ? (
        <EventNesting event={event} state={state} sync={sync} onOpenTask={onOpenTask} />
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
    </>
  );
  const label = event ? `Event: ${event.title}` : "New event";
  if (onSheet) {
    return (
      <View style={styles.form} accessibilityLabel={label}>
        {fields}
      </View>
    );
  }
  return (
    <View style={[styles.panel, { maxHeight: height * 0.45 }]} accessibilityLabel={label}>
      <ScrollView contentContainerStyle={styles.form}>{fields}</ScrollView>
    </View>
  );
}

function useLastEventSpace(wanted: boolean): string | null {
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    readLastSpace("event").then((spaceId) => {
      if (current) setLast(spaceId);
    });
    return () => {
      current = false;
    };
  }, [wanted]);
  return last;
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
        <Field
          label="First day"
          style={styles.half}
          value={draft.startsOn}
          onChangeText={(startsOn) => onChange({ startsOn })}
          placeholder="As in 2026-11-17"
        />
        {draft.allDay ? null : (
          <Field
            label="Starts at"
            style={styles.half}
            value={draft.startTime}
            onChangeText={(startTime) => onChange({ startTime })}
            placeholder="As in 19:00"
          />
        )}
      </View>
      <View style={styles.row}>
        <Field
          label="Last day"
          style={styles.half}
          value={draft.endsOn}
          onChangeText={(endsOn) => onChange({ endsOn })}
          placeholder="As in 2026-11-17"
        />
        {draft.allDay ? null : (
          <Field
            label="Ends at"
            style={styles.half}
            value={draft.endTime}
            onChangeText={(endTime) => onChange({ endTime })}
            placeholder="As in 20:00"
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  panel: {
    ...band,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    gap: spacing.extraSmall,
  },
  form: { gap: spacing.small },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  heading: { ...text.heading, flexGrow: 1 },
  event: { paddingVertical: spacing.extraSmall },
  title: text.entry,
  line: text.detail,
  half: { flex: 1, minWidth: 140 },
  problem: { ...text.detail, ...textState.alert },
});
