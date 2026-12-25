import {
  amountTyped,
  amountWords,
  type ChangeValue,
  change,
  changeOwed,
  minorDigits,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { View } from "react-native";
import { Choice, ChoiceGroup } from "../../design/choices";
import { stylesFrom } from "../../design/design";
import { keepsCaret } from "../../design/views";
import { WordButton } from "../../design/word-button";
import { Words } from "../../design/words";
import { useClock } from "../../household/clock";
import { useHousehold, useView } from "../../household/household-context";
import { useEditor, useOpenInPanel, useTypedInPanel } from "../../writing/editor-context";
import { debtOf, statementToTakeBack } from "../budget-now";
import { rateTyped, statementDay } from "../budget-words";
import { amountIn, amountSoFar, type Key, rateIn, rateSoFar, typedWith } from "../keypad";
import { Keypad } from "./keypad";

type Box = "owed" | "rate";

type Typed = Record<Box, string | null>;

const nothing: Typed = { owed: null, rate: null };

const rateDigits = 2;

/** What a Debt owes and its yearly rate, as a statement of today says, typed on keys in the
 *  keyboard's place, with the way to take back the statement before. While a draft is open, that's
 *  only there for a statement the draft sets. */
export function OwedPanel({ item, currency, box }: { item: Item; currency: string; box: Box }) {
  const editor = useEditor();
  const household = useHousehold();
  const { today } = useClock();
  const styles = useStyles();
  const facts = useView((view) => debtOf(view, item, today));
  const { typed, before, setTyped } = useTypedInPanel(nothing, () => ({
    owed: facts.worked?.balance ?? (facts.statement && Number(facts.statement.balance)),
    rate: facts.rate,
    toTakeBack: statementToTakeBack(household.view.get(), item, today),
    all: [...household.view.get().rows.debtStatement.values()],
  }));
  const [open, setOpen] = useOpenInPanel("box", box);
  const digits = minorDigits(currency);
  const press = (key: Key) => {
    const was = open === "owed" ? amountTyped(before.owed ?? 0, currency) : ratesWas(before.rate);
    const from = {
      typed: typed[open],
      before: was,
      digits: open === "owed" ? digits : rateDigits,
    };
    const next = typedWith(from, key);
    if (next === null || (open === "rate" && rateIn(next) === null)) return;
    const now = { ...typed, [open]: next };
    setTyped(now);
    editor.typeChanges(changesFor(now));
  };
  const changesFor = ({ owed, rate }: Typed): ChangeValue[] => {
    if (owed === null && before.owed === null) return [];
    const values = {
      ...(owed === null ? {} : { balance: amountIn(owed, currency) }),
      ...(rate === null ? {} : { rate: rateIn(rate) ?? 0 }),
    };
    return changeOwed(item, before.all, values, today).changes;
  };
  const takeBack = (statementId: string) => {
    editor.typeChanges([]);
    editor.change(() => [change({ case: "debtDeleteStatement", value: { statementId } })]);
    editor.closePanel();
  };
  const boxes: { id: Box; name: string; value: string }[] = [
    {
      id: "owed",
      name: "Still owed",
      value:
        typed.owed === null
          ? amountWords(before.owed ?? 0, currency)
          : amountSoFar(typed.owed, currency),
    },
    { id: "rate", name: "Yearly rate", value: rateSoFar(typed.rate ?? ratesWas(before.rate)) },
  ];
  return (
    <View style={styles.panel}>
      <ChoiceGroup role="tablist" style={styles.boxes}>
        {boxes.map(({ id, name, value }) => (
          <Choice
            key={id}
            {...keepsCaret}
            role="tab"
            isPicked={open === id}
            aria-label={`${name}: ${value}`}
            onPick={() => setOpen(id)}
            style={[styles.box, open === id && styles.openBox]}
          >
            <Words kind="detail">{name}</Words>
            <Words kind="typedOwed">{value}</Words>
          </Choice>
        ))}
      </ChoiceGroup>
      <Keypad hasPoint={open === "rate" || digits > 0} onKey={press} />
      {before.toTakeBack ? (
        <Words kind="detail" style={styles.takeBack}>
          <WordButton
            words={`Take back the statement of ${statementDay(before.toTakeBack.on, today)}`}
            onPress={() => before.toTakeBack && takeBack(before.toTakeBack.id)}
          />
        </Words>
      ) : null}
    </View>
  );
}

function ratesWas(rate: number | null): string {
  return rate === null ? "" : rateTyped(rate);
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  panel: { paddingTop: grow(8), paddingHorizontal: spacing.close },
  boxes: {
    flexDirection: "row",
    gap: grow(8),
    paddingBottom: spacing.row,
    paddingHorizontal: spacing.close,
  },
  box: {
    flex: 1,
    minWidth: 0,
    height: grow(52),
    justifyContent: "center",
    paddingHorizontal: spacing.edge,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  openBox: { boxShadow: `inset 0 0 0 ${lines.strong}px ${colours.ink}` },
  takeBack: { paddingVertical: spacing.mark, textAlign: "center" },
}));
