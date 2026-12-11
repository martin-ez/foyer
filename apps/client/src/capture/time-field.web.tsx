import { type CSSProperties, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Picture } from "../design/pictures";
import { text } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";

/** A time of day, as in 19:00, or "" for none, named `label`: the browser's own time field, drawn
 *  as a button that says `label` until a time is set. People type a time, as in 1930, or step it
 *  with the arrow keys, and a phone opens its own wheel. */
export function TimeField({
  label,
  time,
  onChange,
}: {
  label: string;
  time: string;
  onChange: (time: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const says = time === "" && !focused;
  return (
    <View style={[styles.field, focused ? styles.focused : null]}>
      <Picture picture="clock" size={sizes.icon.button} colour={colours.label} />
      {says ? (
        <Text style={text.smallButton} aria-hidden>
          {label}
        </Text>
      ) : null}
      <input
        type="time"
        className={timeFieldClass}
        aria-label={label}
        value={time}
        onChange={(event) => onChange(event.currentTarget.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={says ? coveringStyle : inputStyle}
      />
    </View>
  );
}

const timeFieldClass = "foyer-time-field";

if (typeof document !== "undefined") {
  const sheet = document.createElement("style");
  sheet.textContent = `.${timeFieldClass}::-webkit-calendar-picker-indicator { display: none; }`;
  document.head.append(sheet);
}

const inputStyle = {
  ...text.smallButton,
  appearance: "none",
  border: "none",
  background: "transparent",
  padding: 0,
  outline: "none",
} as CSSProperties;

const coveringStyle = {
  ...inputStyle,
  position: "absolute",
  left: 0,
  top: 0,
  width: "100%",
  height: "100%",
  opacity: 0,
} as CSSProperties;

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    height: sizes.smallButton,
    paddingHorizontal: spacing.medium,
    borderWidth: lines.stroke,
    borderColor: colours.outline,
    borderRadius: radii.round,
  },
  focused: { borderColor: colours.faint, backgroundColor: colours.shade },
});
