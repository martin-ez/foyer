import { budgetKindName, budgetKinds, byPosition } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";

/** Whether an item is a bill paid by hand: a budget item someone pays, which shows on its due
 *  dates and is ticked when it's paid, as a repeating task is. */
export function isBill(item: Pick<Item, "kind" | "paidByHand">): boolean {
  return item.kind === ItemKind.BUDGET && item.paidByHand;
}

/** The bills paid by hand in a space, in the order of the Budget space's list: by their kinds'
 *  order, then by their positions. */
export function billsInOrder(spaceId: string, items: Iterable<Item>): Item[] {
  return [...items]
    .filter((item) => item.spaceId === spaceId && isBill(item))
    .sort((a, b) => kindPlace(a) - kindPlace(b) || byPosition(a, b));
}

/** An amount in a currency's minor units, such as cents, as people read it, such as "$120" or
 *  "$12.50": with the currency's symbol, and its fraction only when there is one. Without a
 *  currency, or with a code that isn't one, a minor unit is a hundredth, with no symbol. */
export function describeAmount(amount: bigint | number, currency: string, locale?: string): string {
  const known = currency === "" ? null : currencyFormat(locale, currency);
  const digits = known?.resolvedOptions().maximumFractionDigits ?? 2;
  const value = Number(amount) / 10 ** digits;
  const fraction = Number.isInteger(value) ? 0 : digits;
  const options = { minimumFractionDigits: fraction, maximumFractionDigits: fraction };
  return known
    ? (currencyFormat(locale, currency, options)?.format(value) ?? value.toFixed(fraction))
    : new Intl.NumberFormat(locale, options).format(value);
}

/** A currency's symbol, as `describeAmount` sets it, such as "$", and whether it comes before the
 *  number, or null without a currency or with a code that isn't one. */
export function currencySymbol(
  currency: string,
  locale?: string,
): { symbol: string; before: boolean } | null {
  const parts = currency === "" ? [] : (currencyFormat(locale, currency)?.formatToParts(0) ?? []);
  const at = parts.findIndex(({ type }) => type === "currency");
  const number = parts.findIndex(({ type }) => type === "integer");
  const symbol = parts[at]?.value;
  return symbol === undefined ? null : { symbol, before: at < number };
}

function currencyFormat(
  locale: string | undefined,
  currency: string,
  options: Intl.NumberFormatOptions = {},
): Intl.NumberFormat | null {
  const style = { ...options, style: "currency", currency } as const;
  return (
    numberFormat(locale, { ...style, currencyDisplay: "narrowSymbol" }) ??
    numberFormat(locale, { ...style, currencyDisplay: "symbol" })
  );
}

function numberFormat(
  locale: string | undefined,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat | null {
  try {
    return new Intl.NumberFormat(locale, options);
  } catch {
    return null;
  }
}

function kindPlace(item: Pick<Item, "budgetKind">): number {
  const name = budgetKindName(item.budgetKind);
  return name === null ? budgetKinds.length : budgetKinds.indexOf(name);
}
