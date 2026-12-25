import {
  budgetOftens,
  type ChangeValue,
  changeDue,
  changeOften,
  changePaidByHand,
  isPayable,
  nextDue,
  oftenOf,
  oftenWords,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { View } from "react-native";
import { ChoiceGroup } from "../../design/choices";
import type { Hue } from "../../design/colours";
import { stylesFrom } from "../../design/design";
import { Radio, RadioGroup } from "../../design/radio";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useClock } from "../../household/clock";
import { dayWords } from "../../household/date-words";
import { upperFirst } from "../../household/repeat-words";
import { useEditor, useOpenInPanel } from "../../writing/editor-context";
import { FieldTab } from "../../writing/panels/field-tab";
import { MonthInPanel } from "../../writing/panels/month-picker";
import { oftenChoice } from "../budget-words";

/** The fields of how often a budget item comes, of which one is open. */
export type OftenField = "often" | "due" | "paid";

/** How often a budget item comes, when it's next due, and for what can be paid by hand, whether it
 *  is: each with its value at the top, and below them what changes the one that's open. */
export function OftenPanel({ item, field, hue }: { item: Item; field: OftenField; hue: Hue }) {
  const editor = useEditor();
  const { today } = useClock();
  const styles = useStyles();
  const [open, setOpen] = useOpenInPanel("field", field);
  const isIncome = item.budget?.kind === BudgetKind.INCOME;
  const often = oftenOf(item.repeat);
  const due = nextDue(item, today);
  const byHand = item.task;
  const change = (how: (now: Item) => ChangeValue[]) =>
    editor.change((view, id) => {
      const now = view.item(id);
      return now ? how(now) : null;
    });
  const dueOn = (day: string) => change((now) => changeDue(now, day, today));
  const fields: { id: OftenField; name: string; value: string }[] = [
    {
      id: "often",
      name: isIncome ? "Comes in" : "Repeats",
      value: often ? oftenChoice(often) : upperFirst(oftenWords(item.repeat)),
    },
    { id: "due", name: isIncome ? "Next" : "Next due", value: dayWords(due, today) },
    ...(isPayable(item.budget?.kind ?? BudgetKind.UNSPECIFIED)
      ? [{ id: "paid" as const, name: "Paid", value: byHand ? "By hand" : "Automatic" }]
      : []),
  ];
  return (
    <View style={styles.panel}>
      <ChoiceGroup role="tablist" style={styles.fields}>
        {fields.map(({ id, name, value }) => (
          <FieldTab
            key={id}
            name={name}
            value={value}
            isSet
            isOpen={open === id}
            hue={hue}
            onOpen={() => setOpen(id)}
          />
        ))}
      </ChoiceGroup>
      {open === "often" ? (
        <RadioGroup name={fields[0]?.name} style={styles.choices}>
          {budgetOftens.map((each) => (
            <Choice
              key={each}
              title={oftenChoice(each)}
              isChosen={each === often}
              onPress={() => change((now) => changeOften(now, each, today))}
            />
          ))}
        </RadioGroup>
      ) : null}
      {open === "due" ? (
        <MonthInPanel
          first={due}
          last={due}
          today={today}
          hue={hue}
          beside={[{ title: "Today", isSo: due === today, onPress: () => dueOn(today) }]}
          onPick={dueOn}
        />
      ) : null}
      {open === "paid" ? (
        <RadioGroup name="Paid" style={styles.ways}>
          <Choice
            title="By hand"
            says="It shows on Today when it’s due, and you tick it"
            isChosen={byHand}
            onPress={() => change((now) => changePaidByHand(now, true, today))}
          />
          <Choice
            title="Automatic"
            says="The bank pays it. Nothing to tick"
            isChosen={!byHand}
            onPress={() => change((now) => changePaidByHand(now, false, today))}
          />
        </RadioGroup>
      ) : null}
    </View>
  );
}

function Choice({
  title,
  says,
  isChosen,
  onPress,
}: {
  title: string;
  says?: string;
  isChosen: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const tone = isChosen ? "onInk" : "ink";
  return (
    <Radio
      {...keepsCaret}
      isPicked={isChosen}
      onPick={() => isChosen || onPress()}
      style={[says ? styles.way : styles.choice, isChosen && styles.chosen]}
    >
      <Words kind={says ? "choice" : "smallChoice"} tone={tone}>
        {title}
      </Words>
      {says ? (
        <Words kind="detail" {...(isChosen ? { tone } : {})}>
          {says}
        </Words>
      ) : null}
    </Radio>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  panel: { paddingVertical: spacing.beside, paddingHorizontal: spacing.mark },
  fields: { flexDirection: "row", gap: spacing.close, paddingBottom: grow(8) },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: grow(7) },
  choice: {
    flexBasis: "40%",
    flexGrow: 1,
    height: grow(44),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  ways: { gap: grow(8) },
  way: {
    paddingVertical: spacing.beside,
    paddingHorizontal: spacing.heading,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
}));
