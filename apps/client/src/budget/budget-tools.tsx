import { amountWords, plainText, titleAndAmount } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { KindSquare } from "../design/marks";
import type { HouseholdView } from "../household/view";
import type { On, Panel } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import { PictureMark, Tool } from "../writing/tool";
import { shortOftenWords } from "./budget-words";
import { factsOfKind, type KindFacts } from "./kinds";
import { AmountPanel } from "./panels/amount-panel";
import { BudgetKindPanel } from "./panels/budget-kind-panel";
import { OftenPanel } from "./panels/often-panel";
import { OwedPanel } from "./panels/owed-panel";

/** What the tools need to know of the row of the Budget someone is on. */
export type OnBudget = {
  kind: KindFacts;
  /** The item, or null on a heading. */
  item: Item | null;
  currency: string;
  /** What it comes to each time, as set or as typed after its name, or null without an amount. */
  amount: string | null;
};

/** What there's to know of the row of the Budget someone is on, or null anywhere else. */
export function onBudget(view: HouseholdView, on: On): OnBudget | null {
  const currency = view.rows.household?.currency ?? "";
  const line = view.rows.line.get(on.id);
  const item = view.item(on.id);
  if (line?.budgetKind) {
    return { kind: factsOfKind(line.budgetKind), item: null, currency, amount: null };
  }
  if (!item?.budget) return null;
  const set = Number(item.budget.amount);
  const amount = set > 0 ? set : titleAndAmount(plainText(on.text), currency).amount;
  return {
    kind: factsOfKind(item.budget.kind),
    item,
    currency,
    amount: amount === null ? null : amountWords(amount, currency),
  };
}

/** The tools for a row of the Budget: its kind, and on an item, its amount and how often it comes.
 *  In a toolbar that `floats`, the amount gives way too once the others can't any more. */
export function BudgetTools({ on, facts, floats }: { on: On; facts: OnBudget; floats: boolean }) {
  const editor = useEditor();
  const { kind, item, amount } = facts;
  const { hue } = kind;
  const isOpen = (...panels: Panel[]) => on.panel !== null && panels.includes(on.panel);
  const often =
    item && item.budget?.kind !== BudgetKind.BUDGET ? shortOftenWords(item.repeat) : null;
  const oftenOpen = isOpen("often", "due", "paid");
  return (
    <>
      <Tool
        mark={<KindSquare hue={hue} size={14} />}
        word={kind.name}
        label={`Kind: ${kind.name}`}
        isSet
        isOpen={isOpen("budgetKind")}
        shrinks
        hue={hue}
        onPress={() => editor.openPanel("budgetKind")}
      />
      {item ? (
        <Tool
          mark={
            <PictureMark
              icon="amount"
              size={20}
              isSet={amount !== null}
              isOpen={isOpen("amount")}
            />
          }
          word={amount ?? "Amount"}
          label={amount === null ? "Give it an amount" : `Amount: ${amount}`}
          isSet={amount !== null}
          isOpen={isOpen("amount")}
          shrinks={floats && "last"}
          hue={hue}
          onPress={() => editor.openPanel("amount")}
        />
      ) : null}
      {often === null ? null : (
        <Tool
          mark={<PictureMark icon="often" size={20} isSet isOpen={oftenOpen} />}
          word={often}
          label={`How often: ${often}`}
          isSet
          isOpen={oftenOpen}
          shrinks
          hue={hue}
          onPress={() => (oftenOpen ? editor.closePanel() : editor.openPanel("often"))}
        />
      )}
    </>
  );
}

/** What one of the Budget's tools opens, or nothing for a panel that isn't the Budget's. */
export function BudgetPanel({ panel, facts }: { panel: Panel; facts: OnBudget }) {
  const { kind, item, currency } = facts;
  if (panel === "budgetKind") {
    const hasAmount = (item?.budget?.amount ?? 0n) > 0n;
    return <BudgetKindPanel kind={kind.kind} isHeading={item === null} hasAmount={hasAmount} />;
  }
  if (!item) return null;
  switch (panel) {
    case "amount":
      return <AmountPanel item={item} currency={currency} />;
    case "often":
    case "due":
    case "paid":
      return <OftenPanel item={item} field={panel} hue={kind.hue} />;
    case "owed":
    case "rate":
      return <OwedPanel item={item} currency={currency} box={panel} />;
    default:
      return null;
  }
}
