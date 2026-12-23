import { debtRateLimit, minorDigits, readAmount, roundAmountWords } from "@foyer/shared/documents";
import { rateWords } from "./budget-words";

/** A key for typing a number: a digit, the point, or what takes the last one away. */
export type Key = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "erase";

/** Every key, in the order a pad shows them. */
export const keys: readonly Key[] = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  ".",
  "0",
  "erase",
];

/** The key someone pressed on a keyboard, or null for one that types no number. */
export function keyOf(pressed: string): Key | null {
  if (pressed === "Backspace") return "erase";
  if (pressed === ",") return ".";
  return keys.find((key) => key === pressed && key !== "erase") ?? null;
}

/** What's typed after a key: the first one starts over from nothing, while taking one away starts
 *  from `before`, the number that was there. Null when there's no such number. */
export function typedWith(
  { typed, before, digits }: { typed: string | null; before: string; digits: number },
  key: Key,
): string | null {
  if (key === "erase") return (typed ?? before).slice(0, -1);
  const next = `${typed ?? ""}${key}`;
  const [whole = "", part] = next.split(".");
  const isOne = next.split(".").length <= 2 && whole.length <= mostDigits;
  const fits = part === undefined || (digits > 0 && part.length <= digits);
  return isOne && fits ? next : null;
}

/** The amount in what someone typed so far, in the currency's minor units. */
export function amountIn(typed: string, currency: string): number {
  return readAmount(typed.startsWith(".") ? `0${typed}` : typed, currency) ?? 0;
}

/** An amount as someone types it, such as "$1,250.5", with the point as soon as it's there. */
export function amountSoFar(typed: string, currency: string): string {
  const [whole = "", part] = typed.split(".");
  const units = Number(whole) * 10 ** minorDigits(currency);
  return `${roundAmountWords(units, currency)}${part === undefined ? "" : `.${part}`}`;
}

/** The yearly rate in what someone typed so far, in hundredths of a percent, or null when it's more
 *  than any Debt has. */
export function rateIn(typed: string): number | null {
  const rate = Math.round(Number(typed === "." ? "0" : typed) * 100);
  return rate <= debtRateLimit ? rate : null;
}

/** A yearly rate as someone types it, such as "19.%". */
export function rateSoFar(typed: string): string {
  return typed === "" ? rateWords(0) : `${typed}%`;
}

const mostDigits = 8;
