import { Pressable } from "react-native";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { fitsWords, keepsCaret } from "../../design/views";
import { Words } from "../../design/words";

/** One of the fields at the top of a panel, with its value under its name. The open one is in the
 *  colour of `hue`. */
export function FieldTab({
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

const useStyles = stylesFrom(({ grow, radii }) => ({
  field: {
    flex: 1,
    height: grow(46),
    justifyContent: "center",
    paddingHorizontal: grow(8),
    borderRadius: radii.tool,
  },
}));
