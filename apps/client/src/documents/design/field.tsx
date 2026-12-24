import type { Ref } from "react";
import { TextInput, type TextInputInstance, type TextInputProps, View } from "react-native";
import { stylesFrom, useDesign } from "./design";
import { Words } from "./words";

/** One line that someone types on a page, such as a name, under its `label` unless that's only
 *  `said` to screen readers. A `code` is larger, in capitals. When what they typed has a `problem`,
 *  its edge turns red and the words are under it. */
export function Field({
  label,
  said = false,
  code = false,
  problem,
  ...rest
}: Pick<
  TextInputProps,
  "value" | "onChangeText" | "onSubmitEditing" | "maxLength" | "enterKeyHint"
> & {
  label: string;
  said?: boolean;
  code?: boolean;
  problem: string | null;
  ref?: Ref<TextInputInstance>;
}) {
  const { text } = useDesign();
  const styles = useStyles();
  return (
    <View>
      {said ? null : (
        <Words kind="fieldLabel" aria-hidden style={styles.label}>
          {label}
        </Words>
      )}
      <TextInput
        aria-label={label}
        allowFontScaling={false}
        autoCapitalize={code ? "characters" : "sentences"}
        autoComplete="off"
        autoCorrect={!code}
        spellCheck={!code}
        submitBehavior="submit"
        {...rest}
        style={[
          code ? text.typedCode : text.menuRow,
          styles.field,
          code && styles.code,
          problem !== null && styles.wrong,
        ]}
      />
      {problem === null ? null : (
        <Words kind="problem" role="alert" style={styles.problem}>
          {problem}
        </Words>
      )}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines, radii, sizes, spacing }) => ({
  label: { paddingBottom: spacing.names * 2 },
  field: {
    height: sizes.field,
    paddingVertical: 0,
    paddingHorizontal: spacing.edge,
    borderRadius: radii.field,
    borderWidth: lines.field,
    borderColor: colours.faint,
    backgroundColor: colours.card,
  },
  code: {
    height: sizes.codeField,
    paddingHorizontal: spacing.card,
    borderRadius: radii.codeField,
    textTransform: "uppercase",
  },
  wrong: { borderColor: colours.red },
  problem: { paddingTop: spacing.beside },
}));
