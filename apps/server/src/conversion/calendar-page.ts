/** What one of today's calendar pages is called, such as "22 December 2026" or "Week of 21 December
 *  2026", and its first day, from the page's id. */
export function calendarPageOf(pageId: string): { title: string; date: string } {
  const [kind = "", named = ""] = pageId.split(":");
  if (kind === "month") {
    const date = `${named}-01`;
    return { title: inWords(date, { month: "long", year: "numeric" }), date };
  }
  const day = inWords(named, { day: "numeric", month: "long", year: "numeric" });
  return { title: kind === "week" ? `Week of ${day}` : day, date: named };
}

function inWords(date: string, parts: Intl.DateTimeFormatOptions): string {
  const at = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", { ...parts, timeZone: "UTC" }).format(at);
}
