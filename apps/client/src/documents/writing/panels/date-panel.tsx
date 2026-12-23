import {
  dayOf,
  endingOn,
  lastDayOf,
  parseRepeat,
  type RepeatRule,
  shownIn,
  startingOn,
  timeOf,
  type WhenValue,
} from "@foyer/shared/documents";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { fitsWords, keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useClock } from "../../household/clock";
import { longDayWords, repeatWord, shortDayWords, timeWords } from "../../household/date-words";
import { useEditor } from "../editor-context";
import { MonthPicker } from "./month-picker";
import { TimePicker } from "./time-picker";

type Field = "date" | "time" | "lastDay" | "repeat";

/** When something is: its date, time, last day and repeats, each with its value at the top, and
 *  below them what changes the one that's open. */
export function DatePanel({
  when,
  repeat,
  hue,
}: {
  when: WhenValue | null;
  repeat: string;
  hue: Hue;
}) {
  const editor = useEditor();
  const { today, timeZone } = useClock();
  const styles = useStyles();
  const [open, setOpen] = useState<Field>("date");
  const shown = when && { ...when, ...shownIn(when, timeZone) };
  const first = shown && dayOf(shown.starts);
  const last = shown && lastDayOf(shown);
  const isOverDays = first !== last;
  const time = shown ? timeOf(shown.starts) : "";
  const change = (next: WhenValue) =>
    editor.setWhen({ ...next, timeZone: timeOf(next.starts) === "" ? "" : timeZone });
  const base = shown ?? { starts: today, ends: "", timeZone: "" };
  const fields: { id: Field; name: string; value: string; isSet: boolean }[] = [
    {
      id: "date",
      name: "Date",
      value: first ? shortDayWords(first, today) : "None",
      isSet: first !== null,
    },
    { id: "time", name: "Time", value: time ? timeWords(time) : "None", isSet: time !== "" },
    {
      id: "lastDay",
      name: "Last day",
      value: !last ? "None" : isOverDays ? shortDayWords(last, today) : "Same day",
      isSet: isOverDays,
    },
    { id: "repeat", name: "Repeats", value: repeatWord(repeat), isSet: repeat !== "" },
  ];
  return (
    <View style={styles.panel}>
      <View role="tablist" style={styles.fields}>
        {fields.map(({ id, name, value, isSet }) => (
          <FieldTab
            key={id}
            name={name}
            value={value}
            isSet={isSet}
            isOpen={open === id}
            hue={hue}
            onPress={() => setOpen(id)}
          />
        ))}
      </View>
      {open === "date" ? (
        <MonthPicker
          first={first}
          last={last}
          today={today}
          hue={hue}
          beside={[
            {
              title: "Today",
              isSo: first === today,
              onPress: () => change(startingOn(shown, today)),
            },
            { title: "No date", isSo: !first, onPress: () => editor.setWhen(null) },
          ]}
          onPick={(day) => change(startingOn(shown, day))}
        />
      ) : null}
      {open === "time" ? <TimePicker when={base} today={today} onChange={change} /> : null}
      {open === "lastDay" ? (
        <MonthPicker
          first={first}
          last={last}
          today={today}
          hue={hue}
          beside={[
            { title: "Same day", isSo: !isOverDays, onPress: () => change(endingOn(base, null)) },
          ]}
          onPick={(day) => change(endingOn(base, day))}
        />
      ) : null}
      {open === "repeat" ? <Repeats repeat={repeat} day={first ?? today} /> : null}
    </View>
  );
}

function FieldTab({
  name,
  value,
  isSet,
  isOpen,
  hue,
  onPress,
}: {
  name: string;
  value: string;
  isSet: boolean;
  isOpen: boolean;
  hue: Hue;
  onPress: () => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  return (
    <Pressable
      role="tab"
      aria-selected={isOpen}
      aria-label={`${name}: ${value}`}
      {...keepsCaret}
      onPress={onPress}
      style={[styles.field, fitsWords, isOpen && { backgroundColor: colours.hues[hue].open }]}
    >
      <Words kind="fieldName" {...(isOpen ? { tone: "strong" } : {})}>
        {name}
      </Words>
      <Words
        kind={isSet ? "fieldSet" : "field"}
        {...(isOpen && !isSet ? { tone: "strong" } : {})}
        numberOfLines={1}
      >
        {value}
      </Words>
    </Pressable>
  );
}

function Repeats({ repeat, day }: { repeat: string; day: string }) {
  const editor = useEditor();
  const styles = useStyles();
  const often = repeat === "" ? null : (parseRepeat(repeat)?.frequency ?? null);
  const [weekday = ""] = longDayWords(day).split(" ");
  const choices: { often: RepeatRule["frequency"] | null; words: string }[] = [
    { often: null, words: "Never" },
    { often: "daily", words: "Every day" },
    { often: "weekly", words: `Every ${weekday}` },
    { often: "monthly", words: `Every month on the ${ordinal(Number(day.slice(8)))}` },
    { often: "yearly", words: "Every year" },
  ];
  return (
    <View role="radiogroup" aria-label="Repeats" style={styles.repeats}>
      {choices.map((choice) => {
        const isChosen = choice.often === often;
        return (
          <Pressable
            key={choice.words}
            role="radio"
            aria-checked={isChosen}
            {...keepsCaret}
            onPress={() => isChosen || editor.setRepeat(choice.often)}
            style={[styles.repeat, isChosen && styles.chosen]}
          >
            <Words kind="choice" tone={isChosen ? "onInk" : "ink"}>
              {choice.words}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

function ordinal(day: number): string {
  const isTeen = day > 10 && day < 14;
  const ending = isTeen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${ending}`;
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  panel: { paddingVertical: spacing.beside, paddingHorizontal: spacing.mark },
  fields: { flexDirection: "row", gap: spacing.close, paddingBottom: spacing.close },
  field: {
    flex: 1,
    height: grow(46),
    justifyContent: "center",
    paddingHorizontal: grow(8),
    borderRadius: radii.tool,
  },
  repeats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: grow(8),
    paddingTop: spacing.close,
  },
  repeat: {
    height: grow(42),
    justifyContent: "center",
    paddingHorizontal: spacing.heading,
    borderRadius: grow(21),
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
}));
