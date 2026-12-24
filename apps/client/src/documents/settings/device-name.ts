const narrowestTablet = 600;

/** What to call the device someone holds, from how it's touched and the shorter side of its screen:
 *  a phone, an iPad or a computer. */
export function deviceName({
  touch,
  apple,
  shorterSide,
}: {
  touch: boolean;
  apple: boolean;
  shorterSide: number;
}): string {
  if (!touch) return "computer";
  if (shorterSide < narrowestTablet) return "phone";
  return apple ? "iPad" : "tablet";
}
