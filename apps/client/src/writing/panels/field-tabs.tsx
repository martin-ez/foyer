import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { Choice, ChoiceGroup } from "../../design/choices";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { wholeLine } from "../../design/fitting";
import { elementOf } from "../../design/moved-view";
import { keepsCaret } from "../../design/views";
import { WordsOnLine } from "../../design/whole-words";

/** One of the fields that a panel changes, with its value in words. */
export type Field<Id extends string> = { id: Id; name: string; value: string; isSet: boolean };

/** The fields at the top of a panel, as tabs, each with its value under its name. The `open` one is
 *  in the colour of `hue`. They're all in one row, or two in each where that's too narrow. */
export function FieldTabs<Id extends string>({
  fields,
  open,
  hue,
  onOpen,
}: {
  fields: readonly Field<Id>[];
  open: Id;
  hue: Hue;
  onOpen: (id: Id) => void;
}) {
  const { colours, grow, spacing, text } = useDesign();
  const styles = useStyles();
  const room = useRef<HostInstance>(null);
  const [inPairs, setInPairs] = useState(false);
  const needs = fields.map(({ name, value, isSet }) => {
    const widest = Math.max(wholeLine(name, text.fieldName), wholeLine(value, text[kindOf(isSet)]));
    return widest + 2 * grow(besideWords);
  });
  const inOneRow = needs.reduce((sum, need) => sum + need, (needs.length - 1) * spacing.close);
  const look = useCallback(() => {
    if (room.current) setInPairs(elementOf(room.current).offsetWidth < inOneRow);
  }, [inOneRow]);
  useLayoutEffect(look, [look]);
  return (
    <View ref={room} onLayout={look}>
      <ChoiceGroup role="tablist" style={[styles.fields, inPairs && styles.pairs]}>
        {fields.map(({ id, name, value, isSet }, index) => {
          const isOpen = id === open;
          return (
            <Choice
              key={id}
              {...keepsCaret}
              role="tab"
              isPicked={isOpen}
              aria-label={`${name}: ${value}`}
              onPick={() => onOpen(id)}
              style={[
                styles.field,
                inPairs ? styles.inPair : { minWidth: needs[index] },
                isOpen && { backgroundColor: colours.hues[hue].open },
              ]}
            >
              <WordsOnLine kind="fieldName" words={name} tone={isOpen ? "strong" : "label"} />
              <WordsOnLine
                kind={kindOf(isSet)}
                words={value}
                {...(isSet ? {} : { tone: isOpen ? "strong" : "label" })}
              />
            </Choice>
          );
        })}
      </ChoiceGroup>
    </View>
  );
}

const besideWords = 8;

function kindOf(isSet: boolean) {
  return isSet ? "fieldSet" : "field";
}

const useStyles = stylesFrom(({ grow, radii, spacing }) => ({
  fields: { flexDirection: "row", gap: spacing.close },
  pairs: { flexWrap: "wrap" },
  field: {
    flex: 1,
    height: grow(46),
    justifyContent: "center",
    paddingHorizontal: grow(besideWords),
    borderRadius: radii.tool,
  },
  inPair: { flexBasis: "40%" },
}));
