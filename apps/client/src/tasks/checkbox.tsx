import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { clipped, text, textState } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";

/** A box to tick, with the label screen readers announce, and what people read beside it. */
export function Checkbox({
  checked,
  label,
  onChange,
  children,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={checked}
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => onChange(!checked)}
      style={styles.row}
    >
      <CheckMark checked={checked} />
      {children}
    </Pressable>
  );
}

/** The box alone, ticked or not, for views that handle the press themselves. */
export function CheckMark({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.box, checked ? styles.ticked : null]}>
      {checked ? <Text style={styles.tick}>✓</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  box: {
    width: sizes.mark.small,
    height: sizes.mark.small,
    alignItems: "center",
    justifyContent: "center",
    borderColor: colours.faint,
    borderWidth: lines.stroke,
    borderRadius: radii.sticker,
    ...clipped,
  },
  ticked: { backgroundColor: colours.faint, borderColor: colours.faint },
  tick: { ...text.label, ...textState.reversed },
});
