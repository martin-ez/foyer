import { Choice } from "../../design/choices";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { fitsWords, keepsCaret } from "../../design/views";
import { Words } from "../../design/words";

/** One of the fields at the top of a panel, in a group of tabs, with its value under its name. The
 *  open one is in the colour of `hue`. */
export function FieldTab({
  name,
  value,
  isSet,
  isOpen,
  hue,
  onOpen,
}: {
  name: string;
  value: string;
  isSet: boolean;
  isOpen: boolean;
  hue: Hue;
  onOpen: () => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  return (
    <Choice
      {...keepsCaret}
      role="tab"
      isPicked={isOpen}
      aria-label={`${name}: ${value}`}
      onPick={onOpen}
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
    </Choice>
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
