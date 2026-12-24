import type { Ref } from "react";
import {
  type StyleProp,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { stylesFrom, useDesign } from "./design";
import { Picture } from "./picture";
import type { TextKind } from "./tokens";

/** The field someone types in to find something, whose words are set as their `kind` says. */
export function SearchField({
  kind,
  label,
  style,
  ...rest
}: Omit<TextInputProps, "style"> & {
  kind: TextKind;
  label: string;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<TextInputInstance>;
}) {
  const { colours, text } = useDesign();
  const styles = useStyles();
  return (
    <View style={[styles.field, style]}>
      <Picture icon="search" size={20} tone="label" />
      <TextInput
        aria-label={label}
        placeholderTextColor={colours.label}
        autoComplete="off"
        {...rest}
        style={[text[kind], styles.input]}
      />
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines, radii, sizes, spacing }) => ({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    height: sizes.touch,
    paddingHorizontal: spacing.edge,
    borderWidth: lines.hair,
    borderColor: colours.edge,
    borderRadius: radii.button,
    backgroundColor: colours.card,
  },
  input: { flex: 1, minWidth: 0, height: "100%", outlineWidth: 0 },
}));
