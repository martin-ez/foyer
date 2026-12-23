import { budgetAmountLimit } from "../budget";

const locale = "en-GB";

/** How many digits a currency's minor units take, such as 2 for cents. Without a currency, or with
 *  a code that isn't one, a minor unit is a hundredth. */
export function minorDigits(currency: string): number {
  return formatIn(currency)?.resolvedOptions().maximumFractionDigits ?? 2;
}

/** An amount in a currency's minor units as people read it, such as "$120" or "$12.50": with the
 *  currency's symbol, and its cents only when there are any. */
export function amountWords(amount: number | bigint, currency: string): string {
  const digits = minorDigits(currency);
  const value = Number(amount) / 10 ** digits;
  return written(value, currency, Number.isInteger(value) ? 0 : digits);
}

/** An amount to the nearest whole unit of its currency, such as "$75" for 74.96. */
export function roundAmountWords(amount: number | bigint, currency: string): string {
  return written(Math.round(Number(amount) / 10 ** minorDigits(currency)), currency, 0);
}

/** An amount as someone types it, such as "250" or "12.50", or nothing for 0. */
export function amountTyped(amount: number | bigint, currency: string): string {
  if (Number(amount) === 0) return "";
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

function written(value: number, currency: string, digits: number): string {
  const cents = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  const format = formatIn(currency, cents) ?? new Intl.NumberFormat(locale, cents);
  return format.format(value);
}

function formatIn(currency: string, options: Intl.NumberFormatOptions = {}) {
  if (currency === "") return null;
  try {
    const style = { ...options, style: "currency", currency } as const;
    return new Intl.NumberFormat(locale, { ...style, currencyDisplay: "narrowSymbol" });
  } catch {
    return null;
  }
}
