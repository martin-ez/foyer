import { amountTyped, amountWords, changeAmount, minorDigits } from "@foyer/shared/documents";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { useState } from "react";
import { View } from "react-native";
import { stylesFrom } from "../../design/design";
import { Words } from "../../design/words";
import { useEditor } from "../../writing/editor-context";
import { monthlyWith } from "../budget-now";
import { eachTimeWords } from "../budget-words";
import { amountIn, amountSoFar, type Key, typedWith } from "../keypad";
import { Keypad } from "./keypad";

/** How much a budget item comes to each time, typed on keys in the keyboard's place. What's typed
 *  shows in the Budget at once, and is kept once it's done. */
export function AmountPanel({ item, currency }: { item: Item; currency: string }) {
  const editor = useEditor();
  const styles = useStyles();
  const [typed, setTyped] = useState<string | null>(null);
  const [before] = useState(() => amountTyped(item.budget?.amount ?? 0n, currency));
  const digits = minorDigits(currency);
  const amount = typed === null ? Number(item.budget?.amount ?? 0n) : amountIn(typed, currency);
  const press = (key: Key) => {
    const next = typedWith({ typed, before, digits }, key);
    if (next === null) return;
    setTyped(next);
    editor.typeChanges(changeAmount(item.id, amountIn(next, currency)));
  };
  return (
    <View style={styles.panel}>
      <View aria-live="polite" style={styles.top}>
        <Words kind="typedAmount">
          {typed === null ? amountWords(amount, currency) : amountSoFar(typed, currency)}
        </Words>
        {amount > 0 ? (
          <Words kind="field" tone="strong">
            {eachTimeWords(item, amountWords(monthlyWith(item, amount), currency))}
          </Words>
        ) : null}
      </View>
      <Keypad hasPoint={digits > 0} onKey={press} />
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  panel: { paddingHorizontal: spacing.close },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    height: grow(62),
    paddingHorizontal: spacing.edge,
  },
}));
