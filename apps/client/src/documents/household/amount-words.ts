/** What something costs, from its amount in the smallest unit of a currency, an ISO 4217 code: "€650"
 *  or "€12.50". Without a currency it's a number alone, whose smallest unit is a hundredth. */
export function amountWords(amount: bigint, currency: string): string {
  const format = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-GB", options);
  const money: Intl.NumberFormatOptions = currency
    ? { style: "currency", currency, currencyDisplay: "narrowSymbol" }
    : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const { maximumFractionDigits: digits = 2 } = format(money).resolvedOptions();
  const value = Number(amount) / 10 ** digits;
  const fraction = Number.isInteger(value) ? 0 : digits;
  const shown = { ...money, minimumFractionDigits: fraction, maximumFractionDigits: fraction };
  return format(shown).format(value);
}
