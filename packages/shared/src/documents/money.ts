import { budgetAmountLimit } from "../budget";

const locale = "en-GB";

type Currency = { digits: number; whole: Intl.NumberFormat; exact: Intl.NumberFormat };

const currencies = new Map<string, Currency>();

/** How many digits a currency's minor units take, such as 2 for cents. Without a currency, or with
 *  a code that isn't one, a minor unit is a hundredth. */
export function minorDigits(currency: string): number {
  return currencyOf(currency).digits;
}

/** An amount in a currency's minor units as people read it, such as "$120" or "$12.50": with the
 *  currency's symbol, and its cents only when there are any. */
export function amountWords(amount: number | bigint, currency: string): string {
  const { digits, whole, exact } = currencyOf(currency);
  const value = Number(amount) / 10 ** digits;
  return (Number.isInteger(value) ? whole : exact).format(value);
}

/** An amount to the nearest whole unit of its currency, such as "$75" for 74.96. */
export function roundAmountWords(amount: number | bigint, currency: string): string {
  const { digits, whole } = currencyOf(currency);
  return whole.format(Math.round(Number(amount) / 10 ** digits));
}

/** An amount as someone types it, such as "250" or "12.50", or nothing for 0. */
export function amountTyped(amount: number | bigint, currency: string): string {
  return Number(amount) === 0 ? "" : amountDecimal(amount, currency);
}

/** An amount as a decimal without its currency, such as "250", "12.50" or "-3". */
export function amountDecimal(amount: number | bigint, currency: string): string {
  const digits = minorDigits(currency);
  const value = Number(amount) / 10 ** digits;
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

/** The amount someone typed, in the currency's minor units, or null when it isn't one, such as one
 *  with more digits than its cents have. It can have a symbol, and commas between its thousands. */
export function readAmount(typed: string, currency: string): number | null {
  const digits = minorDigits(currency);
  const bare = typed.trim().replace(/^\p{Sc}\s?|\s?\p{Sc}$/gu, "");
  const [, whole = "", cents = ""] =
    /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d*))?$/.exec(bare) ?? /^(\d+),(\d{2})$/.exec(bare) ?? [];
  if (whole === "" || cents.length > digits) return null;
  const amount = Number(whole.replaceAll(",", "") + cents.padEnd(digits, "0"));
  return amount <= budgetAmountLimit ? amount : null;
}

/** The name and the amount in what someone typed for a budget item, such as "Newspaper 14.50". The
 *  amount is null when the last word isn't one, or there's no name before it. */
export function titleAndAmount(
  typed: string,
  currency: string,
): { title: string; amount: number | null } {
  const words = typed.trim();
  const [, title = "", last = ""] = /^(.*\S)\s+(\S+)$/s.exec(words) ?? [];
  const amount = last === "" ? null : readAmount(last, currency);
  return amount ? { title, amount } : { title: words, amount: null };
}

function currencyOf(code: string): Currency {
  const known = currencies.get(code);
  if (known) return known;
  const style = styleOf(code);
  const { maximumFractionDigits } = new Intl.NumberFormat(locale, style).resolvedOptions();
  const digits = style.currency ? (maximumFractionDigits ?? 2) : 2;
  const formatWith = (cents: number) =>
    new Intl.NumberFormat(locale, {
      ...style,
      minimumFractionDigits: cents,
      maximumFractionDigits: cents,
    });
  const currency = { digits, whole: formatWith(0), exact: formatWith(digits) };
  currencies.set(code, currency);
  return currency;
}

function styleOf(code: string): Intl.NumberFormatOptions {
  const style = { style: "currency", currency: code, currencyDisplay: "narrowSymbol" } as const;
  try {
    new Intl.NumberFormat(locale, style);
    return style;
  } catch {
    return {};
  }
}
