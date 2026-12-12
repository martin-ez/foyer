import { type ComponentRef, type Ref, useState } from "react";
import {
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { FieldHandwriting } from "../ink/field-handwriting";
import { text, textState } from "./styles";
import { colours, lines, sizes, spacing } from "./tokens";

/** A line to write on under its `label`, which also names it for screen readers, who alone hear it
 *  when it's `labelHidden`. It's black while written on, with the keyboard or the Pencil, and red
 *  with the reason under it given a `problem`. `style` lays it out, such as its width in a row, and
 *  `ref` reaches its text input. */
export function Field({
  label,
  labelHidden = false,
  plain = false,
  look = "entry",
  problem = null,
  style,
  multiline = false,
  onFocus,
  onBlur,
  ref,
  ...input
}: Omit<TextInputProps, "style" | "accessibilityLabel" | "aria-label"> & {
  ref?: Ref<ComponentRef<typeof TextInput>>;
  label: string;
  labelHidden?: boolean;
  /** Leaves out the line, where what's around it shows where to write, as in the capture. */
  plain?: boolean;
  /** The kind of text written in it. */
  look?: "entry" | "capture" | "note";
  problem?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const [writing, setWriting] = useState(false);
  const [inked, setInked] = useState(false);
  const textLook = look === "entry" ? null : text[look];
  return (
    <View style={[styles.field, style]}>
      {labelHidden ? null : (
        <Text style={text.label} aria-hidden>
          {label}
        </Text>
      )}
      <FieldHandwriting
        value={input.value ?? ""}
        onChangeText={input.editable === false ? undefined : input.onChangeText}
        spaced={(input.keyboardType ?? "default") === "default"}
        multiline={multiline}
        textStyle={[text.entry, textLook]}
        onInk={setInked}
      >
        <TextInput
          {...input}
          ref={ref}
          multiline={multiline}
          accessibilityLabel={label}
          accessibilityHint={problem ?? undefined}
          placeholderTextColor={colours.faint}
          selectionColor={colours.black}
          onFocus={(event) => {
            setWriting(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setWriting(false);
            onBlur?.(event);
          }}
          style={[
            styles.line,
            textLook,
            multiline ? styles.lines : null,
            plain
              ? styles.plain
              : problem
                ? styles.refused
                : writing || inked
                  ? styles.writing
                  : null,
          ]}
        />
      </FieldHandwriting>
      {problem ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.extraSmall },
  line: {
    ...text.entry,
    height: sizes.touchTarget,
    padding: 0,
    borderBottomColor: colours.outline,
    borderBottomWidth: lines.stroke,
    outlineStyle: "solid",
    outlineWidth: 0,
  },
  lines: {
    height: undefined,
    minHeight: sizes.touchTarget * 2,
    paddingVertical: spacing.small,
    textAlignVertical: "top",
  },
  plain: { borderBottomWidth: 0 },
  writing: { borderBottomColor: colours.black, borderBottomWidth: lines.writing },
  refused: { borderBottomColor: colours.red, borderBottomWidth: lines.writing },
  problem: { ...text.detail, ...textState.alert },
});
