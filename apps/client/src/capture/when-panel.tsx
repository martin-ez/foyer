import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { EventTimeDraft } from "../calendar/events";
import { Button } from "../design/buttons";
import { Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import { colours, lines, sizes, spacing } from "../design/tokens";
import { Checkbox } from "../tasks/checkbox";
import { RepeatPicker } from "../tasks/repeat-picker";
import type { RepeatChoice } from "../tasks/repeats";
import { chipDay, neverRepeats, type TaskWhen } from "./capture-start";
import { type DayCounts, MonthPicker } from "./month-picker";
import { TimeField } from "./time-field";
import {
  eventEndingAt,
  eventEndingOn,
  eventOnDay,
  eventStartingAt,
  offerOf,
  repeatOffers,
  repeatOnNewDay,
  repeatTitle,
} from "./when-picking";

type Pane = "month" | "repeat" | "custom";

/** When a task is, picked on Foyer's own month, with Time, Repeat and Clear under it. A time or a
 *  repeat set with no day picked sets today. Repeat opens a list worded from the day, and Custom
 *  there every way a task can repeat; Clear takes the day, its time and the repeat away. */
export function TaskWhenPanel({
  when,
  today,
  counts,
  onChange,
}: {
  when: TaskWhen;
  today: string;
  counts: DayCounts;
  onChange: (when: TaskWhen) => void;
}) {
  const [pane, setPane] = useState<Pane>("month");
  const [height, setHeight] = useState(0);
  const day = when.date === "" ? today : when.date;
  const repeat = (choice: RepeatChoice) => onChange({ ...when, date: day, repeat: choice });

  if (pane === "repeat") {
    const offers = repeatOffers(day);
    const offered = offerOf(offers, when.repeat);
    return (
      <View style={{ height }}>
        <PaneHead
          back={chipDay(day, today)}
          backLabel="Back to the month"
          title="Repeat"
          onBack={() => setPane("month")}
        />
        <ScrollView accessibilityRole="radiogroup" accessibilityLabel="Repeat">
          {offers.map((offer) => (
            <Choice
              key={offer.label}
              label={offer.label}
              chosen={offer === offered}
              onChoose={() => {
                repeat(offer.choice);
                setPane("month");
              }}
            />
          ))}
          <Choice label="Custom…" chosen={offered === null} onChoose={() => setPane("custom")} />
        </ScrollView>
      </View>
    );
  }
  if (pane === "custom") {
    return (
      <View style={{ height }}>
        <PaneHead
          back="Repeat"
          backLabel="Back to Repeat"
          title="Custom"
          onBack={() => setPane("repeat")}
        />
        <ScrollView>
          <RepeatPicker choice={when.repeat} date={day} onChange={repeat} />
        </ScrollView>
      </View>
    );
  }
  return (
    <View onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
      <MonthPicker
        picked={when.date}
        today={today}
        counts={counts}
        onPick={(date) =>
          onChange({ ...when, date, repeat: repeatOnNewDay(when.repeat, when.date, date) })
        }
      />
      <View style={styles.controls}>
        <TimeField
          label="Time"
          time={when.time}
          onChange={(time) => onChange({ ...when, date: time === "" ? when.date : day, time })}
        />
        <Button
          title={repeatTitle(when.repeat)}
          accessibilityLabel={`Repeat: ${repeatTitle(when.repeat)}`}
          picture="repeat"
          small
          onPress={() => setPane("repeat")}
        />
        <View style={styles.end}>
          <Button
            title="Clear"
            look="quiet"
            small
            onPress={() => onChange({ date: "", time: "", repeat: neverRepeats })}
          />
        </View>
      </View>
    </View>
  );
}

/** When an event is, on Foyer's own month, with its start and end, or All day. Picking a day or a
 *  start moves the whole event; an end not after the start is on the next day. `lastDay` adds a
 *  month to pick its last day, no earlier than its first; without it, All day keeps to one day. */
export function EventWhenPanel({
  draft,
  today,
  counts,
  lastDay = false,
  onChange,
}: {
  draft: EventTimeDraft;
  today: string;
  counts: DayCounts;
  lastDay?: boolean;
  onChange: (draft: EventTimeDraft) => void;
}) {
  const [pane, setPane] = useState<"month" | "last">("month");

  if (pane === "last") {
    return (
      <View>
        <PaneHead
          back={chipDay(draft.startsOn, today)}
          backLabel="Back to the first day"
          title="Last day"
          onBack={() => setPane("month")}
        />
        <MonthPicker
          picked={draft.endsOn}
          today={today}
          counts={counts}
          earliest={draft.startsOn}
          onPick={(date) => {
            onChange(eventEndingOn(draft, date));
            setPane("month");
          }}
        />
      </View>
    );
  }
  const allDay = (on: boolean): EventTimeDraft => {
    if (lastDay) return { ...draft, allDay: on };
    return on
      ? { ...draft, allDay: on, endsOn: draft.startsOn }
      : eventEndingAt({ ...draft, allDay: on }, draft.endTime);
  };
  return (
    <View>
      <MonthPicker
        picked={draft.startsOn}
        today={today}
        counts={counts}
        onPick={(date) => onChange(eventOnDay(draft, date))}
      />
      <View style={styles.controls}>
        {draft.allDay ? null : (
          <>
            <TimeField
              label="Starts at"
              time={draft.startTime}
              onChange={(time) => onChange(eventStartingAt(draft, time))}
            />
            <Text style={text.smallButton} aria-hidden>
              –
            </Text>
            <TimeField
              label="Ends at"
              time={draft.endTime}
              onChange={(time) => onChange(eventEndingAt(draft, time))}
            />
          </>
        )}
        {lastDay ? (
          <Button
            title={`Until ${chipDay(draft.endsOn, today)}`}
            accessibilityLabel={`Last day: ${chipDay(draft.endsOn, today)}`}
            picture="calendar"
            small
            onPress={() => setPane("last")}
          />
        ) : null}
        <View style={styles.end}>
          <Checkbox checked={draft.allDay} label="All day" onChange={(on) => onChange(allDay(on))}>
            <Text style={text.smallButton}>All day</Text>
          </Checkbox>
        </View>
      </View>
    </View>
  );
}

function PaneHead({
  back,
  backLabel,
  title,
  onBack,
}: {
  back: string;
  backLabel: string;
  title: string;
  onBack: () => void;
}) {
  return (
    <View style={styles.head}>
      <View style={styles.side}>
        <Button
          title={`‹ ${back}`}
          accessibilityLabel={backLabel}
          look="link"
          small
          onPress={onBack}
        />
      </View>
      <Text style={text.pickerHeading} role="heading">
        {title}
      </Text>
      <View style={styles.side} />
    </View>
  );
}

function Choice({
  label,
  chosen,
  onChoose,
}: {
  label: string;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={chosen}
      accessibilityLabel={label}
      onPress={onChoose}
      style={({ pressed }) => [styles.choice, pressed ? styles.pressed : null]}
    >
      <Text style={[text.pickerDay, styles.choiceWords, chosen ? textState.chosen : null]}>
        {label}
      </Text>
      {chosen ? (
        <Picture picture="chosen" size={sizes.captureSheet.menu.tick} colour={colours.strong} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    marginTop: spacing.small,
    paddingTop: spacing.small,
    borderTopColor: colours.rule,
    borderTopWidth: lines.hairline,
  },
  end: { marginLeft: "auto" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: sizes.touchTarget,
  },
  side: { flex: 1, flexDirection: "row" },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    height: sizes.whenPicker.row,
    borderBottomColor: colours.surface,
    borderBottomWidth: lines.hairline,
  },
  choiceWords: { flex: 1 },
  pressed: { backgroundColor: colours.shade },
});
