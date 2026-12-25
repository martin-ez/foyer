import {
  canRepeat,
  dayOf,
  endingOn,
  lastDayOf,
  repeatingOf,
  shownIn,
  startingOn,
  timeOf,
  type WhenValue,
  writtenAs,
} from "@foyer/shared";
import { useRef } from "react";
import { type HostInstance, View } from "react-native";
import { ChoiceGroup } from "../../design/choices";
import type { Hue } from "../../design/colours";
import { stylesFrom } from "../../design/design";
import { useClock } from "../../household/clock";
import { shortDayWords, timeWords } from "../../household/date-words";
import { useView } from "../../household/household-context";
import { shortRepeatWords } from "../../household/repeat-words";
import { useEditor, useOpenInPanel } from "../editor-context";
import { FieldTab } from "./field-tab";
import { MonthInPanel } from "./month-picker";
import { Repeats } from "./repeats";
import { TimePicker } from "./time-picker";

type Field = "date" | "time" | "lastDay" | "repeat";

/** When the item or the line `id` is: its date, time, last day and repeats, each with its value at
 *  the top, and below them what changes the one that's open. Something that can't repeat has no
 *  repeats there. */
export function DatePanel({ id: of, when, hue }: { id: string; when: WhenValue | null; hue: Hue }) {
  const editor = useEditor();
  const { today, timeZone } = useClock();
  const styles = useStyles();
  const [picked, setPicked] = useOpenInPanel<Field>("field", "date");
  const panel = useRef<HostInstance>(null);
  const closesList = useRef<(() => void) | null>(null);
  const { repeating, mayRepeat } = useView((view) => {
    const item = view.item(of);
    return { repeating: item ? repeatingOf(item) : null, mayRepeat: !item || canRepeat(item) };
  });
  const open = picked === "repeat" && !mayRepeat ? "date" : picked;
  const shown = when && { ...when, ...shownIn(when, timeZone) };
  const first = shown && dayOf(shown.starts);
  const last = shown && lastDayOf(shown);
  const isOverDays = first !== last;
  const time = shown ? timeOf(shown.starts) : "";
  const change = (next: WhenValue) => editor.setWhen(writtenAs(when, next, timeZone));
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
  ];
  if (mayRepeat) {
    fields.push({
      id: "repeat",
      name: "Repeats",
      value: shortRepeatWords(repeating),
      isSet: repeating !== null,
    });
  }
  return (
    <View
      ref={panel}
      tabIndex={-1}
      onStartShouldSetResponder={() => closesList.current !== null}
      onResponderRelease={() => closesList.current?.()}
      style={styles.panel}
    >
      <View style={styles.open}>
        <ChoiceGroup role="tablist" style={styles.fields}>
          {fields.map(({ id, name, value, isSet }) => (
            <FieldTab
              key={id}
              name={name}
              value={value}
              isSet={isSet}
              isOpen={open === id}
              hue={hue}
              onOpen={() => setPicked(id)}
            />
          ))}
        </ChoiceGroup>
        {open === "date" ? (
          <MonthInPanel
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
          <MonthInPanel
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
        {open === "repeat" ? (
          <Repeats key={of} id={of} hue={hue} panel={panel} closesList={closesList} />
        ) : null}
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  panel: { flexGrow: 1, outlineWidth: 0 },
  open: { paddingVertical: spacing.beside, paddingHorizontal: spacing.mark },
  fields: { flexDirection: "row", gap: spacing.close, paddingBottom: spacing.close },
}));
