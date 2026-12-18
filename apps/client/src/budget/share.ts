/** A part of a whole as a whole percentage, such as "58%", and "<1%" for a part too small to round
 *  to one, or null when there's no whole to take a part of. */
export function formatShare(part: number, whole: number, locale?: string): string | null {
  if (whole <= 0) return null;
  const share = part / whole;
  const format = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  if (part > 0 && share < 0.005) return `<${format.format(0.01)}`;
  return format.format(share);
}
