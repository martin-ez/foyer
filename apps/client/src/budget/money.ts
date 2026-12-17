/** An amount in minor units of `currency`, an ISO 4217 code, as people read it: "$5,760", or
 *  "$11.99" with minor units left, which `whole` rounds away, half up. Without a currency it knows,
 *  the number alone, counting 2 digits of minor units. */
export function describeMoney(
  amount: number,
  currency: string,
  { whole = false, locale }: { whole?: boolean; locale?: string } = {},
): string {
  const inCurrency = currencyFormat(currency, locale);
  const digits = inCurrency?.resolvedOptions().maximumFractionDigits ?? 2;
  const unit = 10 ** digits;
  const fraction = !whole && amount % unit !== 0 ? digits : 0;
  return new Intl.NumberFormat(locale, {
    ...(inCurrency ? { style: "currency", currency } : {}),
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  }).format(whole ? Math.round(amount / unit) : amount / unit);
}

function currencyFormat(currency: string, locale: string | undefined): Intl.NumberFormat | null {
  if (currency === "") return null;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency });
  } catch {
    return null;
  }
}
