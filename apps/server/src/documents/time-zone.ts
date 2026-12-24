import { Code, ConnectError } from "@connectrpc/connect";
import { isTimeZone } from "@foyer/shared/documents";

/** Fails a call as an invalid argument when the time zone it gives isn't one. */
export function checkTimeZone(name: string): void {
  if (isTimeZone(name)) return;
  throw new ConnectError(`“${name}” isn't a time zone Foyer knows.`, Code.InvalidArgument);
}
