/** An amount of money in `currency`'s minor units, such as cents, as people read it in `locale`:
 *  "$4,008" when it's whole, "$11.99" when it isn't. Before the household has a currency, or with
 *  one it can't read, the amount shows as a number with two decimals when it isn't whole. */
export function formatMoney(amount: number, currency: string, locale?: string): string {
  const digits = minorDigits(currency);
  const value = amount / 10 ** (digits ?? 2);
  const whole = amount % 10 ** (digits ?? 2) === 0;
  const fraction = {
    minimumFractionDigits: whole ? 0 : (digits ?? 2),
    maximumFractionDigits: digits ?? 2,
  };
  if (digits === null) return new Intl.NumberFormat(locale, fraction).format(value);
  return new Intl.NumberFormat(locale, { style: "currency", currency, ...fraction }).format(value);
}

/** A part of a whole as a whole percentage, such as "58%", and "<1%" for a part too small to round
 *  to one, or null when there's no whole to take a part of. */
export function formatShare(part: number, whole: number, locale?: string): string | null {
  if (whole <= 0) return null;
  const share = part / whole;
  const format = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  if (part > 0 && share < 0.005) return `<${format.format(0.01)}`;
  return format.format(share);
}

function minorDigits(currency: string): number | null {
  if (currency === "") return null;
  try {
    const format = new Intl.NumberFormat("en", { style: "currency", currency });
    return format.resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return null;
  }
}
