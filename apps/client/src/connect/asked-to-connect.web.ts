import type { AskedToConnect } from "./connecting";

const connectPath = "/connect";
const codeParameter = "code";
const appParameter = "client_id";

/** What an app asks for at the address that connects one, or null at any other address. */
export function askedToConnect(): AskedToConnect | null {
  const { pathname, search } = window.location;
  if (pathname !== connectPath) return null;
  const parameters = new URLSearchParams(search);
  return parameters.has(appParameter)
    ? { by: "itself", query: search.slice(1) }
    : { by: "code", code: parameters.get(codeParameter) ?? "" };
}

/** The address where an app asks to connect. */
export function connectAddress(asked: AskedToConnect): string {
  if (asked.by === "itself") return `${connectPath}?${asked.query}`;
  return asked.code === ""
    ? connectPath
    : `${connectPath}?${new URLSearchParams({ [codeParameter]: asked.code })}`;
}

/** Leaves the address that connects an app for `address`, in its place in the browser's history. */
export function leaveConnecting(address: string): void {
  window.history.replaceState(null, "", address);
}

/** Gives an app its answer, by opening its `address` in place of Foyer. */
export function answerApp(address: string): void {
  window.location.assign(address);
}
