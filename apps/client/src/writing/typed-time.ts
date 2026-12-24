/** A time of day someone typed, such as "4:07pm" or "16.30", as "HH:MM", or null when it isn't
 *  one. */
export function timeFrom(typed: string): string | null {
  const parts = /^(\d{1,2})(?:[:. h]?(\d{2}))? ?(am|pm|a|p)?$/i.exec(typed.trim());
  if (!parts) return null;
  const [, hoursTyped = "", minutes = "00", half] = parts;
  const hours = Number(hoursTyped);
  if (Number(minutes) > 59 || hours > 23 || (half && (hours < 1 || hours > 12))) return null;
  const isAfternoon = half?.toLowerCase().startsWith("p");
  const of24 = half ? (hours % 12) + (isAfternoon ? 12 : 0) : hours;
  return `${String(of24).padStart(2, "0")}:${minutes}`;
}

/** A length someone typed, such as "1h20", "1:20" or "90 min", in minutes, or null when it isn't
 *  one. */
export function lengthFrom(typed: string): number | null {
  const words = typed.trim().toLowerCase();
  const inHours = /^(\d{1,2})(?:[.,](\d))? ?h(?:ours?|rs?)?$/.exec(words);
  if (inHours) return positive(Number(`${inHours[1]}.${inHours[2] ?? 0}`) * 60);
  const inBoth = /^(\d{1,2})(?: ?h(?:ours?|rs?)? ?|:)(\d{1,2}) ?(?:m(?:in(?:utes?|s)?)?)?$/.exec(
    words,
  );
  if (inBoth) return positive(Number(inBoth[1]) * 60 + Number(inBoth[2]));
  const inMinutes = /^(\d{1,4}) ?(?:m(?:in(?:utes?|s)?)?)?$/.exec(words);
  return inMinutes ? positive(Number(inMinutes[1])) : null;
}

function positive(minutes: number): number | null {
  return minutes > 0 ? Math.round(minutes) : null;
}
