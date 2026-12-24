import { isNewAppAddress, newAppAddress } from "@foyer/shared/documents";
import type { App } from "./kept-usual-app";

const longestWait = 2000;
const todaysStart = "calendar";
const todaysPlaces = ["", todaysStart, "inbox", "budget", "spaces"];

/** The app that opens and the address it opens at, and whether it's there as the one that opens at
 *  Foyer's usual address, rather than the new app at its own. */
export type Opening = { app: App; address: string; isUsual: boolean };

/** Which app opens `at` an address. At Foyer's usual address, it's the one this browser `kept`, or
 *  when it kept none, the one the backend answers when `ask`ed, or today's when that takes long.
 *  An address the new app `wrote` itself, as when it's reloaded, stays as it is there. */
export async function whichApp(
  at: URL,
  {
    kept,
    ask,
    wrote = false,
  }: { kept: App | null; ask: () => Promise<App | null>; wrote?: boolean },
): Promise<Opening> {
  const { pathname, search } = at;
  if (isNewAppAddress(pathname)) {
    if (kept !== "new") return { app: "new", address: pathname + search, isUsual: false };
    const page = pathname.slice(newAppAddress.length) || "/";
    return { app: "new", address: page + search, isUsual: true };
  }
  const app = kept ?? (await Promise.race([ask(), longWait()])) ?? "todays";
  if (app === "new" && wrote) return { app, address: pathname + search, isUsual: true };
  return { app, address: app === "new" ? inNewApp(at) : inTodaysApp(at), isUsual: true };
}

function longWait(): Promise<null> {
  return new Promise((resolve) => setTimeout(() => resolve(null), longestWait));
}

function inTodaysApp({ pathname, search }: URL): string {
  return todaysPlaces.includes(pathname.split("/")[1] ?? "") ? pathname + search : "/";
}

function inNewApp({ pathname, search, searchParams }: URL): string {
  const [, place, spaceId] = pathname.split("/");
  const id = searchParams.getAll("open").at(-1) || (place === "spaces" ? spaceId : "");
  if (id) return `/${id}`;
  return (place === todaysStart ? "/" : pathname) + search;
}
