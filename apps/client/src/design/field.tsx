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
import { Chip } from "../people/chip";
import { memberColour } from "../people/members";
import { text, textState } from "./styles";
import { colours, lines, sizes, someoneWriting, spacing } from "./tokens";

/** Someone else writing what a field holds, and the household's members, who mark them. */
export type FieldWriter = {
  memberId: string;
  members: readonly { id: string; name: string }[];
};

/** A line to write on under its `label`, which also names it for screen readers, who alone hear it
 *  when it's `labelHidden`. It's black while written on, and red with the reason under it given a
 *  `problem`. `style` lays it out, such as its width in a row, and `ref` reaches its text input. */
export function Field({
  label,
  labelHidden = false,
  plain = false,
  look = "entry",
  problem = null,
  writer = null,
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
  look?: "entry" | "capture" | "note" | "amount";
  problem?: string | null;
  /** Someone else writing in it: their colour washes its line, their chip sits at its start, and
   *  nobody else changes it meanwhile. */
  writer?: FieldWriter | null;
  style?: StyleProp<ViewStyle>;
}) {
  const [writing, setWriting] = useState(false);
  const [inked, setInked] = useState(false);
  const textLook = look === "entry" ? null : text[look];
  const editable = writer === null && input.editable !== false;
  return (
    <View style={[styles.field, style]}>
      {labelHidden ? null : (
        <Text style={text.label} aria-hidden>
          {label}
        </Text>
      )}
      <View>
        <FieldHandwriting
          value={input.value ?? ""}
          onChangeText={editable ? input.onChangeText : undefined}
          spaced={(input.keyboardType ?? "default") === "default"}
          multiline={multiline}
          textStyle={[text.entry, textLook]}
          onInk={setInked}
        >
          <TextInput
            {...input}
            editable={editable}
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
                  : editable && (writing || inked)
                    ? styles.writing
                    : null,
              writer ? styles.afterChip : null,
            ]}
          />
        </FieldHandwriting>
        {writer ? <WriterOnField writer={writer} multiline={multiline} /> : null}
      </View>
      {problem ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

function WriterOnField({ writer, multiline }: { writer: FieldWriter; multiline: boolean }) {
  const { memberId, members } = writer;
  const name = members.find(({ id }) => id === memberId)?.name || "Someone";
  return (
    <View style={[styles.mark, multiline ? styles.markAtTop : null]}>
      <View style={[styles.wash, { backgroundColor: memberColour(memberId, members) }]} />
      <View accessible accessibilityLabel={`${name} is writing here`}>
        <Chip memberId={memberId} members={members} />
      </View>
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
  afterChip: { paddingLeft: sizes.person.chip.width + spacing.small },
  mark: {
    position: "absolute",
    inset: 0,
    flexDirection: "row",
    alignItems: "center",
    pointerEvents: "none",
  },
  markAtTop: { alignItems: "flex-start", paddingTop: spacing.small },
  wash: { position: "absolute", inset: 0, opacity: someoneWriting.wash },
  writing: { borderBottomColor: colours.black, borderBottomWidth: lines.writing },
  refused: { borderBottomColor: colours.red, borderBottomWidth: lines.writing },
  problem: { ...text.detail, ...textState.alert },
});
