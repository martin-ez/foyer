import {
  dayOf,
  lasting,
  lengthOf,
  startingAt,
  timeOf,
  usualLength,
  type WhenValue,
  withoutTime,
} from "@foyer/shared";
import { type ReactNode, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { stylesFrom, useDesign } from "../../design/design";
import { keepsCaret } from "../../design/views";
import { useWidestWord } from "../../design/whole-words";
import { Words } from "../../design/words";
import { dayInSentence, lengthWords, shortDayWords, timeWords } from "../../household/date-words";
import { usesMouse } from "../desk";
import { lengthFrom, timeFrom } from "../typed-time";
import { Wheel } from "./wheel";

const day = 24 * 60;
const noon = "12:00";
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const minutes = Array.from({ length: 12 }, (_, step) => step * 5);

/** When something starts, and how long it lasts, or over several days, when it ends. Its hours and
 *  minutes turn like wheels, and with a mouse they can be typed too. */
export function TimePicker({
  when,
  today,
  onChange,
}: {
  when: WhenValue;
  today: string;
  onChange: (when: WhenValue) => void;
}) {
  const styles = useStyles();
  const start = timeOf(when.starts);
  const isSet = start !== "";
  const length = lengthOf(when) ?? usualLength;
  const lastDay = when.ends === "" ? dayOf(when.starts) : dayOf(when.ends);
  const isOverDays = isSet ? length >= day : lastDay > dayOf(when.starts);
  const end = timeOf(isSet ? lasting(when, length).ends : `T${noon}`) || noon;
  const setStart = (time: string) => onChange(startingAt(when, time));
  const setLength = (lasts: number) => {
    const timed = isSet ? when : startingAt(when, noon);
    onChange(lasting(timed, Math.max(5, lasts)));
  };
  const setEnd = (time: string) => {
    const timed = isSet ? when : startingAt(when, noon);
    const over = Math.floor(length / day) * day;
    const from = minutesOf(timeOf(timed.starts));
    const lasts = over + minutesOf(time) - from;
    onChange(lasting(timed, lasts > 0 ? lasts : lasts + day));
  };
  const until = lasting(isSet ? when : startingAt(when, noon), length).ends;
  const isNextDay = !isOverDays && dayOf(until) > dayOf(when.starts);
  return (
    <View>
      <View style={styles.halves}>
        <Half
          title="Starts"
          hasNarrowField={isOverDays}
          typed={isSet ? timeWords(start) : ""}
          takesTyped={(typed) => {
            const time = timeFrom(typed);
            if (time) setStart(time);
            return time !== null;
          }}
        >
          <TimeWheels of="Starts" time={isSet ? start : noon} isSet={isSet} onPick={setStart} />
        </Half>
        {isOverDays ? (
          <Half
            title={`Ends, ${shortDayWords(lastDay, today)}`}
            hasNarrowField
            typed={isSet ? timeWords(end) : ""}
            takesTyped={(typed) => {
              const time = timeFrom(typed);
              if (time) setEnd(time);
              return time !== null;
            }}
          >
            <TimeWheels of="Ends" time={end} isSet={isSet} onPick={setEnd} />
          </Half>
        ) : (
          <Half
            title="Lasts"
            typed={isSet ? lengthWords(length) : ""}
            takesTyped={(typed) => {
              const lasts = lengthFrom(typed);
              if (lasts) setLength(lasts);
              return lasts !== null;
            }}
          >
            <Wheel
              label="Lasts, hours"
              values={hours}
              value={Math.floor(length / 60)}
              words={(hour) => `${hour} h`}
              isSet={isSet}
              onPick={(hour) => setLength(hour * 60 + (length % 60))}
            />
            <Wheel
              label="Lasts, minutes"
              values={minutes}
              value={nearest(length % 60)}
              words={(minute) => `${minute} min`}
              isSet={isSet}
              onPick={(minute) => setLength(Math.floor(length / 60) * 60 + minute)}
            />
          </Half>
        )}
      </View>
      <View style={styles.footer}>
        <Pressable
          role="button"
          aria-disabled={!isSet}
          {...keepsCaret}
          onPress={isSet ? () => onChange(withoutTime(when)) : undefined}
          style={styles.noTime}
        >
          <Words kind="beside" tone={isSet ? "ink" : "faint"}>
            No time
          </Words>
        </Pressable>
        {isSet ? (
          <Words kind="part">
            {isOverDays
              ? `Until ${dayInSentence(dayOf(until), today)}, ${timeWords(timeOf(until))}`
              : `Until ${timeWords(timeOf(until))}${isNextDay ? ", the next day" : ""}`}
          </Words>
        ) : null}
      </View>
    </View>
  );
}

function TimeWheels({
  of,
  time,
  isSet,
  onPick,
}: {
  of: string;
  time: string;
  isSet: boolean;
  onPick: (time: string) => void;
}) {
  const at = minutesOf(time);
  const [hour, minute] = [Math.floor(at / 60), at % 60];
  const pick = (nextHour: number, nextMinute: number) =>
    onPick(`${twoDigits(nextHour)}:${twoDigits(nextMinute)}`);
  return (
    <>
      <Wheel
        label={`${of}, hour`}
        values={hours}
        value={hour}
        words={String}
        isSet={isSet}
        onPick={(next) => pick(next, minute)}
      />
      <Wheel
        label={`${of}, minutes`}
        values={minutes}
        value={nearest(minute)}
        words={twoDigits}
        isSet={isSet}
        onPick={(next) => pick(hour, next)}
      />
    </>
  );
}

function Half({
  title,
  hasNarrowField = false,
  typed,
  takesTyped,
  children,
}: {
  title: string;
  hasNarrowField?: boolean;
  typed: string;
  takesTyped: (typed: string) => boolean;
  children: ReactNode;
}) {
  const { text } = useDesign();
  const styles = useStyles();
  const widest = useWidestWord(title, "part");
  const [typing, setTyping] = useState<string | null>(null);
  const done = () => {
    if (typing !== null && typing.trim() !== "") takesTyped(typing);
    setTyping(null);
  };
  return (
    <View style={styles.half}>
      <View style={styles.title}>
        <Words kind="part" style={[styles.about, { flexBasis: widest }]}>
          {title}
        </Words>
        {usesMouse() ? (
          <TextInput
            aria-label={`${title}, typed`}
            value={typing ?? typed}
            onChangeText={setTyping}
            onBlur={done}
            onSubmitEditing={done}
            style={[text.field, styles.typed, hasNarrowField && styles.narrow]}
          />
        ) : null}
      </View>
      <View style={styles.wheels}>
        <View aria-hidden style={styles.band} />
        {children}
      </View>
    </View>
  );
}

function minutesOf(time: string): number {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function nearest(minute: number): number {
  return (Math.round(minute / 5) * 5) % 60;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

const useStyles = stylesFrom(({ colours, grow, lines, spacing }) => ({
  halves: { flexDirection: "row", gap: spacing.beside },
  half: { flex: 1, minWidth: 0 },
  title: {
    flexGrow: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    justifyContent: "flex-end",
    columnGap: spacing.close,
    paddingHorizontal: grow(8),
  },
  about: { flexGrow: 1, flexShrink: 1, marginVertical: grow(5) },
  typed: {
    width: grow(92),
    maxWidth: "100%",
    height: grow(28),
    marginVertical: grow(1),
    paddingHorizontal: grow(8),
    borderWidth: lines.hair,
    borderColor: colours.edge,
    borderRadius: grow(8),
    backgroundColor: colours.card,
    textAlign: "right",
  },
  narrow: { width: grow(80) },
  wheels: {
    flexDirection: "row",
    borderRadius: grow(13),
    backgroundColor: colours.card,
  },
  band: {
    position: "absolute",
    left: grow(5),
    right: grow(5),
    top: grow(64),
    height: grow(32),
    borderRadius: grow(9),
    backgroundColor: colours.desk,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: grow(40),
    paddingHorizontal: grow(8),
  },
  noTime: { height: "100%", justifyContent: "center" },
}));
