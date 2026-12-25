import { Code, ConnectError } from "@connectrpc/connect";
import { isTimeZone } from "@foyer/shared";

/** Fails a call as an invalid argument when the time zone it gives isn't one. */
export function checkTimeZone(name: string): void {
  if (isTimeZone(name)) return;
  throw new ConnectError(`“${name}” isn't a time zone Foyer knows.`, Code.InvalidArgument);
}

/** Whether two time zones are the same one, which can have more than one name, such as "Europe/Kiev"
 *  and "Europe/Kyiv". An empty name, for none, is only the same as another. */
export function sameZone(a: string, b: string): boolean {
  return a === b || canonicalZone(a) === canonicalZone(b);
}

function canonicalZone(timeZone: string): string {
  if (timeZone === "") return "";
  return new Intl.DateTimeFormat("en-US", { timeZone }).resolvedOptions().timeZone;
}
